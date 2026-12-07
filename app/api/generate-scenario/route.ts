import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { anthropic, describeApiError, fallbackOptions, MODEL } from "@/lib/claude";

export const runtime = "nodejs";
export const maxDuration = 300;

const RequestSchema = z.object({
  /** 実際の商談・接客ログ（複数件まとめて可） */
  log: z.string().min(20).max(100_000),
  /** 補足（自社の商材、作りたいシナリオの方向性など） */
  notes: z.string().max(3000).optional(),
});

// 生成させるシナリオの形。structured outputs で必ずこの形で返させる。
const GeneratedScenarioSchema = z.object({
  title: z.string().describe("シナリオのタイトル（20字程度）"),
  category: z.string().describe("新規開拓 / 商談・交渉 / 既存深耕 / クレーム対応 / 店頭接客 など"),
  summary: z.string().describe("一覧に表示する説明（60字程度）"),
  userRole: z.string().describe("営業側の立場・売るもの・価格・できる譲歩"),
  goal: z.string().describe("営業側のゴール"),
  customer: z.object({
    name: z.string().describe("顧客の呼び方（架空の名前＋役職。例: 中村部長）"),
    profile: z.string().describe("顧客の人物像（業種・規模・役職・年代など。架空の社名にする）"),
    personality: z.string().describe("性格・態度・営業への接し方"),
  }),
  situation: z.string().describe("状況設定"),
  hiddenInfo: z
    .string()
    .describe("顧客だけが知っている情報（本当の課題、予算、決裁者、過去の経験、本音）。箇条書き（・で始まる行）"),
  openingLine: z.string().describe("顧客の第一声。営業側から話し始める場面なら空文字"),
  speechExamples: z
    .array(z.string())
    .describe("ログ中の顧客の特徴的な発言（話し方の見本）。5〜15個。固有名詞は伏せる"),
  criteria: z.array(z.string()).describe("この場面で営業を評価する観点。4〜6個"),
});

const SYSTEM = `あなたは営業研修の設計者です。実際の商談・接客のログを読み、そのお客様の「らしさ」を再現する練習用ロールプレイのシナリオを1つ設計します。

方針:
- ログから、顧客の口調・反応のパターン・よく出る断り文句や懸念・本音を読み取り、それを再現できる人物像にしてください。
- 複数のログがある場合は、共通する典型的な顧客像にまとめてください。
- hiddenInfo には、ログで営業が苦労して引き出した情報や、最後まで引き出せなかったと思われる本音を入れてください。練習相手として、上手に質問すれば引き出せる設定にします。
- 評価観点は、ログで実際に成否を分けたポイントから作ってください。
- 【重要】個人情報・機密の保護: 実在の人名・社名・電話番号・メールアドレス・住所・具体的な取引金額など、個人や会社を特定できる情報は、必ず架空のものに置き換えてください。speechExamples の発言も同様に伏せ字か架空の名前にします。
- すべて日本語で書いてください。`;

export async function POST(req: Request) {
  const parsed = RequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "ログを20文字以上、10万文字以内で入力してください。" }, { status: 400 });
  }
  const { log, notes } = parsed.data;

  try {
    const response = await anthropic.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      ...fallbackOptions(),
      output_config: {
        effort: "high",
        format: betaZodOutputFormat(GeneratedScenarioSchema),
      },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `${notes ? `# 補足\n${notes}\n\n` : ""}# 商談・接客ログ\n<log>\n${log}\n</log>\n\nこのログをもとにロールプレイのシナリオを設計してください。`,
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      return Response.json({ error: "このログからはシナリオを作成できませんでした。" }, { status: 422 });
    }
    if (!response.parsed_output) {
      return Response.json({ error: "シナリオの生成に失敗しました。もう一度お試しください。" }, { status: 502 });
    }
    const g = response.parsed_output;
    return Response.json({
      scenario: {
        ...g,
        id: `custom-${Date.now()}`,
        speechExamples: g.speechExamples.filter((e) => e.trim()).slice(0, 20).map((e) => e.slice(0, 300)),
        criteria: g.criteria.filter((c) => c.trim()).slice(0, 8),
      },
    });
  } catch (error) {
    console.error(error);
    return Response.json({ error: describeApiError(error) }, { status: 500 });
  }
}
