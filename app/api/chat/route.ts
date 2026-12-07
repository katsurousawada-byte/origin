import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import { anthropic, describeApiError, fallbackOptions, MODEL } from "@/lib/claude";
import { buildRoleplaySystemPrompt } from "@/lib/prompts";
import { DifficultySchema, ScenarioSchema } from "@/lib/scenarios";

export const runtime = "nodejs";

const ChatRequestSchema = z.object({
  scenario: ScenarioSchema,
  difficulty: DifficultySchema,
  // 画面に表示している会話（顧客の第一声を除く）。営業担当(user)から始まる。
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(4000),
      }),
    )
    .min(1)
    .max(200),
});

export async function POST(req: Request) {
  const parsed = ChatRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "リクエストの形式が不正です。" }, { status: 400 });
  }
  const { scenario, difficulty, messages } = parsed.data;
  if (messages[0].role !== "user") {
    return Response.json({ error: "会話は営業担当の発言から始めてください。" }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const stream = anthropic.beta.messages.stream({
          model: MODEL,
          max_tokens: 16000,
          ...fallbackOptions(),
          // 会話のテンポを優先。顧客役の返答に深い推論は不要。
          output_config: { effort: "low" },
          // システムプロンプトと会話履歴をキャッシュして、ターンごとのコストと待ち時間を下げる
          cache_control: { type: "ephemeral" },
          system: buildRoleplaySystemPrompt(scenario, difficulty),
          messages: messages as Anthropic.Beta.BetaMessageParam[],
        });

        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }

        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") {
          controller.enqueue(
            encoder.encode("\n（この発言には応答できませんでした。別の言い方で続けてください）"),
          );
        }
        controller.close();
      } catch (error) {
        console.error(error);
        controller.enqueue(encoder.encode(`\n[エラー] ${describeApiError(error)}`));
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
