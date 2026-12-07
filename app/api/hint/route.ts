import { z } from "zod";
import { anthropic, describeApiError, fallbackOptions, MODEL } from "@/lib/claude";
import { DifficultySchema, ScenarioSchema } from "@/lib/scenarios";

export const runtime = "nodejs";

const RequestSchema = z.object({
  scenario: ScenarioSchema,
  difficulty: DifficultySchema,
  transcript: z
    .array(z.object({ speaker: z.enum(["sales", "customer"]), text: z.string().max(4000) }))
    .max(200),
});

const SYSTEM = `あなたは営業ロールプレイを横で見ている営業コーチです。営業担当が次に何を言うか迷っています。
- 今の会話の流れを踏まえ、次の一手を短くアドバイスしてください。
- 形式: 1行目に「ねらい」（何をすべきか、1文）、2行目に「例:」で始まる具体的な言い回しを1つ。合計3行以内。
- 答えを全部教えすぎず、営業担当が自分で考える余地を残してください。
- 顧客の内心は推測でしか分からない前提で話してください。`;

export async function POST(req: Request) {
  const parsed = RequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "リクエストの形式が不正です。" }, { status: 400 });
  }
  const { scenario, transcript } = parsed.data;

  // コーチには顧客の隠れた情報（hiddenInfo）を渡さない。答えを漏らさないため。
  const lines = transcript.length
    ? transcript.map((l) => `${l.speaker === "sales" ? "営業担当" : scenario.customer.name}: ${l.text}`).join("\n")
    : "（まだ会話は始まっていません）";

  try {
    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      ...fallbackOptions(),
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `# 場面
営業担当の立場: ${scenario.userRole}
ゴール: ${scenario.goal}
顧客: ${scenario.customer.name}（${scenario.customer.profile}）
状況: ${scenario.situation}

# ここまでの会話
${lines}

次の一手をアドバイスしてください。`,
        },
      ],
    });

    const text = response.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (response.stop_reason === "refusal" || !text) {
      return Response.json({ error: "ヒントを作成できませんでした。" }, { status: 422 });
    }
    return Response.json({ hint: text });
  } catch (error) {
    console.error(error);
    return Response.json({ error: describeApiError(error) }, { status: 500 });
  }
}
