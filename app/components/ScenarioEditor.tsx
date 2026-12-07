"use client";

import { useState } from "react";
import { emptyScenario, ScenarioSchema, type Scenario } from "@/lib/scenarios";
import { saveCustomScenario } from "@/lib/storage";

type Props = {
  initial: Scenario | null;
  /** true: 新規（ログから生成した下書きを含む） / false: 既存シナリオの編集 */
  isNew: boolean;
  onCancel: () => void;
  onSaved: () => void;
};

export default function ScenarioEditor({ initial, isNew, onCancel, onSaved }: Props) {
  const [s, setS] = useState<Scenario>(initial ?? emptyScenario());
  const [criteriaText, setCriteriaText] = useState(s.criteria.join("\n"));
  const [examplesText, setExamplesText] = useState((s.speechExamples ?? []).join("\n"));
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Scenario>(key: K, value: Scenario[K]) => setS((prev) => ({ ...prev, [key]: value }));
  const setCustomer = (key: keyof Scenario["customer"], value: string) =>
    setS((prev) => ({ ...prev, customer: { ...prev.customer, [key]: value } }));

  const save = () => {
    const candidate: Scenario = {
      ...s,
      summary: s.summary || s.goal,
      criteria: criteriaText
        .split("\n")
        .map((c) => c.trim())
        .filter(Boolean),
      speechExamples: examplesText
        .split("\n")
        .map((c) => c.trim())
        .filter(Boolean),
    };
    const result = ScenarioSchema.safeParse(candidate);
    if (!result.success) {
      setError("必須項目（タイトル・あなたの立場・ゴール・相手の名前と人物像・評価観点1つ以上）を入力してください。評価観点は最大8つ、話し方の見本は最大20個（各300字以内）です。");
      return;
    }
    saveCustomScenario(result.data);
    onSaved();
  };

  return (
    <div className="editor">
      <h2>{!isNew ? "シナリオを編集" : initial ? "生成されたシナリオを確認" : "オリジナルシナリオを作成"}</h2>
      <p className="muted">
        {isNew && initial
          ? "ログから作成した下書きです。内容を確認・修正してから保存してください（実在の名前などが残っていないかも確認してください）。"
          : "自社の商材や実際によくある商談場面を設定すると、より実践的な練習になります。"}
      </p>

      <Field label="タイトル *">
        <input value={s.title} onChange={(e) => set("title", e.target.value)} placeholder="例: 展示会後のフォロー電話" />
      </Field>
      <Field label="一覧に表示する説明">
        <input value={s.summary} onChange={(e) => set("summary", e.target.value)} />
      </Field>

      <fieldset>
        <legend>あなた（営業側）</legend>
        <Field label="立場・売るもの *" hint="会社名、商品・サービスの特徴、価格、できる譲歩など">
          <textarea rows={4} value={s.userRole} onChange={(e) => set("userRole", e.target.value)} />
        </Field>
        <Field label="ゴール *">
          <input value={s.goal} onChange={(e) => set("goal", e.target.value)} placeholder="例: 訪問アポを取る" />
        </Field>
      </fieldset>

      <fieldset>
        <legend>相手（AIが演じる顧客）</legend>
        <Field label="名前・呼び方 *">
          <input value={s.customer.name} onChange={(e) => setCustomer("name", e.target.value)} placeholder="例: 中村部長" />
        </Field>
        <Field label="人物像 *" hint="会社・役職・年代など">
          <textarea rows={2} value={s.customer.profile} onChange={(e) => setCustomer("profile", e.target.value)} />
        </Field>
        <Field label="性格・態度">
          <textarea rows={2} value={s.customer.personality} onChange={(e) => setCustomer("personality", e.target.value)} />
        </Field>
        <Field label="隠れた情報（あなたには見えません）" hint="本当の課題、予算、決裁者、過去の経験、本音など。上手に質問すると引き出せます">
          <textarea rows={5} value={s.hiddenInfo} onChange={(e) => set("hiddenInfo", e.target.value)} />
        </Field>
        <Field label="話し方の見本（1行に1つ）" hint="実際のお客様の発言例。AIが口調・言い回しをまねます">
          <textarea rows={5} value={examplesText} onChange={(e) => setExamplesText(e.target.value)} placeholder={"例: うーん、今すぐって話じゃないんだよね\n例: それ、他社さんも同じこと言ってたけど？"} />
        </Field>
      </fieldset>

      <fieldset>
        <legend>場面</legend>
        <Field label="状況">
          <textarea rows={2} value={s.situation} onChange={(e) => set("situation", e.target.value)} placeholder="例: 展示会の3日後、名刺交換した相手への電話" />
        </Field>
        <Field label="相手の第一声" hint="空欄なら、あなたから話し始めます">
          <input value={s.openingLine} onChange={(e) => set("openingLine", e.target.value)} placeholder="例: はい、中村です。" />
        </Field>
        <Field label="評価観点 *（1行に1つ、最大8つ）">
          <textarea rows={5} value={criteriaText} onChange={(e) => setCriteriaText(e.target.value)} />
        </Field>
      </fieldset>

      {error && <p className="error">{error}</p>}
      <div className="editor-actions">
        <button className="btn ghost" onClick={onCancel}>
          キャンセル
        </button>
        <button className="btn primary" onClick={save}>
          保存
        </button>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {hint && <span className="field-hint">{hint}</span>}
      {children}
    </label>
  );
}
