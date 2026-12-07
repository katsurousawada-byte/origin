import { z } from "zod";

/** 評価結果のスキーマ（Claude の structured outputs で生成させる） */
export const EvaluationSchema = z.object({
  overall_score: z.number().int().describe("総合スコア 0〜100"),
  goal_achieved: z.enum(["achieved", "partial", "not_achieved"]).describe("ゴール達成度"),
  summary: z.string().describe("全体の講評（2〜3文）"),
  criteria: z
    .array(
      z.object({
        name: z.string().describe("評価観点の名前"),
        score: z.number().int().describe("1〜5"),
        comment: z.string().describe("その観点についての具体的なコメント"),
      }),
    )
    .describe("評価観点ごとのスコア"),
  strengths: z.array(z.string()).describe("良かった点（具体的に）"),
  improvements: z
    .array(
      z.object({
        quote: z.string().describe("改善すべき営業担当の実際の発言（会話記録からそのまま引用）"),
        issue: z.string().describe("何が問題か"),
        better_phrase: z.string().describe("代わりにこう言うと良い、という具体的な言い回し"),
      }),
    )
    .describe("改善ポイント（重要なものから最大3つ）"),
  uncovered_needs: z.array(z.string()).describe("引き出せた顧客のニーズ・本音"),
  missed_needs: z.array(z.string()).describe("引き出せなかった顧客のニーズ・本音"),
  next_practice: z.string().describe("次回の練習で意識すべきこと（1〜2文）"),
});

export type Evaluation = z.infer<typeof EvaluationSchema>;

/** 実際の通話の評価: 評価に加えて、話者を判別して整えた会話記録も返させる */
export const RealCallEvaluationSchema = EvaluationSchema.extend({
  transcript: z
    .array(
      z.object({
        speaker: z.enum(["sales", "customer"]).describe("sales=営業担当, customer=お客様（受付スタッフを含む）"),
        text: z.string(),
      }),
    )
    .describe("話者を判別して整えた会話記録"),
});

export const GOAL_LABELS: Record<Evaluation["goal_achieved"], string> = {
  achieved: "達成",
  partial: "一部達成",
  not_achieved: "未達成",
};
