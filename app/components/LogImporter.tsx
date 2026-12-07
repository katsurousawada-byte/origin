"use client";

import { useState } from "react";
import type { Scenario } from "@/lib/scenarios";

type Props = {
  onGenerated: (scenario: Scenario) => void;
  onCancel: () => void;
};

const MAX = 100_000;

export default function LogImporter({ onGenerated, onCancel }: Props) {
  const [log, setLog] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const texts = await Promise.all(Array.from(files).map(async (f) => `--- ${f.name} ---\n${await f.text()}`));
    setLog((prev) => [prev, ...texts].filter(Boolean).join("\n\n"));
  };

  const generate = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/generate-scenario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ log, notes: notes || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `生成に失敗しました (${res.status})`);
      onGenerated(data.scenario as Scenario);
    } catch (e) {
      setError(e instanceof Error ? e.message : "生成に失敗しました");
      setLoading(false);
    }
  };

  return (
    <div className="editor">
      <h2>実際のログからシナリオを作成</h2>
      <p className="muted">
        商談・接客の会話ログを貼り付けると、AIがお客様の人物像・本音・話し方を読み取り、練習用のシナリオを作ります。
        複数のログをまとめて入れると、典型的なお客様像にまとめます。
      </p>
      <div className="notice">
        個人情報の扱い: AIには架空の名前に置き換えるよう指示していますが、送る前に実在の氏名・社名・連絡先などは伏せてください（例: 「A社」「B部長」）。
      </div>

      <label className="field">
        <span className="field-label">会話ログ *</span>
        <span className="field-hint">「営業:」「顧客:」のように話者が分かる形が理想です。テキスト・CSVファイルの読み込みもできます。</span>
        <textarea
          rows={14}
          value={log}
          onChange={(e) => setLog(e.target.value)}
          placeholder={"営業: お世話になっております、〇〇社の△△です。\n顧客: ああ、どうも。で、今日は何の件？\n…"}
        />
        <span className={`field-hint ${log.length > MAX ? "over" : ""}`}>
          {log.length.toLocaleString()} / {MAX.toLocaleString()} 文字
        </span>
      </label>
      <label className="field">
        <span className="field-label">ファイルから読み込む</span>
        <input type="file" accept=".txt,.csv,.md,.log,.tsv" multiple onChange={(e) => loadFiles(e.target.files)} />
      </label>
      <label className="field">
        <span className="field-label">補足（任意）</span>
        <span className="field-hint">自社の商材・価格、練習したい場面、営業側のゴールなど</span>
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>

      {error && <p className="error">{error}</p>}
      <div className="editor-actions">
        <button className="btn ghost" onClick={onCancel} disabled={loading}>
          キャンセル
        </button>
        <button className="btn primary" onClick={generate} disabled={loading || log.trim().length < 20 || log.length > MAX}>
          {loading ? "分析中…（1分ほどかかります）" : "シナリオを生成"}
        </button>
      </div>
    </div>
  );
}
