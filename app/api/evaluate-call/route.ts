import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { anthropic, describeApiError, fallbackOptions, MODEL } from "@/lib/claude";
import { RealCallEvaluationSchema } from "@/lib/evaluation";
import { buildEvaluatorSystemPrompt, buildRealCallEvaluationRequest } from "@/lib/prompts";
import { ScenarioSchema } from "@/lib/scenarios";

export const runtime = "nodejs";
export const maxDuration = 300;

const RequestSchema = z.object({
  /** 評価観点・営業の立場を借りるシナリオ */
  scenario: ScenarioSchema,
  /** 通話の文字起こし（話者ラベルはあってもなくてもよい） */
  rawTranscript: z.string().min(20).max(60_000),
});

export async function POST(req: Request) {
  const parsed = RequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "文字起こしを20文字以上、6万文字以内で入力してください。" }, { status: 400 });
  }
  const { scenario, rawTranscript } = parsed.data;

  try {
    // 整えた会話記録も返すぶん出力が長くなるので、ストリーミングで受けてタイムアウトを避ける
    const stream = anthropic.beta.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      ...fallbackOptions(),
      output_config: {
        effort: "high",
        format: betaZodOutputFormat(RealCallEvaluationSchema),
      },
      system: buildEvaluatorSystemPrompt(),
      messages: [{ role: "user", content: buildRealCallEvaluationRequest(scenario, rawTranscript) }],
    });
    const response = await stream.finalMessage();

    if (response.stop_reason === "refusal") {
      return Response.json({ error: "この通話は評価できませんでした。" }, { status: 422 });
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return Response.json(
        { error: "評価結果の生成に失敗しました。通話が長すぎる場合は分けてお試しください。" },
        { status: 502 },
      );
    }
    const { transcript, ...evaluation } = response.parsed_output;
    return Response.json({ evaluation, transcript });
  } catch (error) {
    console.error(error);
    return Response.json({ error: describeApiError(error) }, { status: 500 });
  }
}
