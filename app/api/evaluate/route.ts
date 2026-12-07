import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { anthropic, describeApiError, fallbackOptions, MODEL } from "@/lib/claude";
import { EvaluationSchema } from "@/lib/evaluation";
import { buildEvaluationRequest, buildEvaluatorSystemPrompt } from "@/lib/prompts";
import { DifficultySchema, ScenarioSchema } from "@/lib/scenarios";

export const runtime = "nodejs";
export const maxDuration = 300;

const EvaluateRequestSchema = z.object({
  scenario: ScenarioSchema,
  difficulty: DifficultySchema,
  transcript: z
    .array(
      z.object({
        speaker: z.enum(["sales", "customer"]),
        text: z.string().max(4000),
      }),
    )
    .min(1)
    .max(200),
});

export async function POST(req: Request) {
  const parsed = EvaluateRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "リクエストの形式が不正です。" }, { status: 400 });
  }
  const { scenario, difficulty, transcript } = parsed.data;

  if (!transcript.some((l) => l.speaker === "sales")) {
    return Response.json({ error: "営業担当の発言がないため評価できません。" }, { status: 400 });
  }

  try {
    const response = await anthropic.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      ...fallbackOptions(),
      output_config: {
        effort: "high",
        format: betaZodOutputFormat(EvaluationSchema),
      },
      system: buildEvaluatorSystemPrompt(),
      messages: [
        { role: "user", content: buildEvaluationRequest(scenario, difficulty, transcript) },
      ],
    });

    if (response.stop_reason === "refusal") {
      return Response.json({ error: "この会話は評価できませんでした。" }, { status: 422 });
    }
    if (!response.parsed_output) {
      return Response.json({ error: "評価結果の生成に失敗しました。もう一度お試しください。" }, { status: 502 });
    }
    return Response.json({ evaluation: response.parsed_output });
  } catch (error) {
    console.error(error);
    return Response.json({ error: describeApiError(error) }, { status: 500 });
  }
}
