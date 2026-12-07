"use client";

import { useState } from "react";
import type { Evaluation } from "@/lib/evaluation";
import type { TranscriptLine } from "@/lib/prompts";
import type { Scenario } from "@/lib/scenarios";

type Props = {
  scenarios: Scenario[];
  onEvaluated: (args: { scenario: Scenario; label: string; transcript: TranscriptLine[]; evaluation: Evaluation }) => void;
  onCancel: () => void;
};

const MAX = 60_000;

export default function RealCallEvaluator({ scenarios, onEvaluated, onCancel }: Props) {
  const [scenarioId, setScenarioId] = useState(scenarios[0]?.id ?? "");
  const [label, setLabel] = useState("");
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scenario = scenarios.find((s) => s.id === scenarioId);

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    setText(await file.text());
    if (!label) setLabel(file.name.replace(/\.[^.]+$/, ""));
  };

  const evaluate = async () => {
    if (!scenario) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/evaluate-call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario, rawTranscript: text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `評価に失敗しました (${res.status})`);
      onEvaluated({ scenario, label: label.trim(), transcript: data.transcript, evaluation: data.evaluation });
    } catch (e) {
      setError(e instanceof Error ? e.message : "評価に失敗しました");
      setLoading(false);
    }
  };

  return (
    <div className="editor">
      <h2>実際の通話を評価</h2>
      <p className="muted">
        実際の通話の文字起こしを貼り付けると、ロープレと同じ観点でフィードバックします。
        話者（営業／お客様）の区別がなくても、AIが文脈から判別します。
      </p>
      <div className="notice">
        お客様の氏名や店名などの個人情報が含まれる場合は、伏せてから貼り付けてください。評価結果はこのブラウザにだけ保存されます。
      </div>

      <label className="field">
        <span className="field-label">評価に使うシナリオ *</span>
        <span className="field-hint">営業の立場・ゴール・評価観点をこのシナリオから使います</span>
        <select value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
          {scenarios.map((s) => (
            <option key={s.id} value={s.id}>
              [{s.category}] {s.title}
            </option>
          ))}
        </select>
      </label>
      {scenario && (
        <p className="small muted">
          評価観点: {scenario.criteria.join(" ／ ")}
        </p>
      )}

      <label className="field">
        <span className="field-label">メモ（任意）</span>
        <span className="field-hint">担当者名や日付など。履歴に表示されます</span>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="例: 佐藤 12/5 午後の架電" />
      </label>

      <label className="field">
        <span className="field-label">通話の文字起こし *</span>
        <textarea
          rows={14}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"お世話になります、株式会社〇〇の△△と申します。\nはい。\n…"}
        />
        <span className={`field-hint ${text.length > MAX ? "over" : ""}`}>
          {text.length.toLocaleString()} / {MAX.toLocaleString()} 文字
        </span>
      </label>
      <label className="field">
        <span className="field-label">ファイルから読み込む</span>
        <input type="file" accept=".txt,.csv,.md,.log,.tsv,.srt,.vtt" onChange={(e) => loadFile(e.target.files?.[0])} />
      </label>

      {error && <p className="error">{error}</p>}
      <div className="editor-actions">
        <button className="btn ghost" onClick={onCancel} disabled={loading}>
          キャンセル
        </button>
        <button
          className="btn primary"
          onClick={evaluate}
          disabled={loading || !scenario || text.trim().length < 20 || text.length > MAX}
        >
          {loading ? "評価中…（1〜2分かかります）" : "この通話を評価"}
        </button>
      </div>
    </div>
  );
}
