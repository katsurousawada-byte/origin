"use client";

import { useState } from "react";
import { GOAL_LABELS } from "@/lib/evaluation";
import { DIFFICULTY_LABELS } from "@/lib/scenarios";
import type { SessionRecord } from "@/lib/storage";

type Props = {
  record: SessionRecord;
  onRetry: () => void;
  onBack: () => void;
};

export default function ResultView({ record, onRetry, onBack }: Props) {
  const { evaluation: ev, scenario } = record;
  const [showTranscript, setShowTranscript] = useState(false);
  const score = Math.max(0, Math.min(100, ev.overall_score));

  return (
    <div className="result">
      <div className="result-top">
        <div className="score-ring" style={{ "--p": score } as React.CSSProperties}>
          <span className="score-num">{score}</span>
          <span className="score-unit">点</span>
        </div>
        <div>
          <p className="muted small">
            {record.kind === "real" ? (
              <>
                <span className="tag tag-real">実際の通話</span> {record.label ? `${record.label} ・ ` : ""}
                {scenario.title}の観点で評価 ・{" "}
              </>
            ) : (
              <>
                {scenario.title} ・ 難易度 {DIFFICULTY_LABELS[record.difficulty]} ・{" "}
              </>
            )}
            {new Date(record.date).toLocaleString("ja-JP")}
          </p>
          <p>
            <span className={`goal goal-${ev.goal_achieved}`}>ゴール {GOAL_LABELS[ev.goal_achieved]}</span>
          </p>
          <p className="summary">{ev.summary}</p>
        </div>
      </div>

      <section className="panel">
        <h3>観点別スコア</h3>
        <ul className="criteria">
          {ev.criteria.map((c) => {
            const s = Math.max(0, Math.min(5, c.score));
            return (
              <li key={c.name}>
                <div className="criteria-head">
                  <span>{c.name}</span>
                  <span className="criteria-score">{s} / 5</span>
                </div>
                <div className="bar">
                  <div className="bar-fill" style={{ width: `${(s / 5) * 100}%` }} />
                </div>
                <p className="small">{c.comment}</p>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="two-col">
        <section className="panel">
          <h3>良かった点</h3>
          <ul className="bullets good">
            {ev.strengths.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h3>顧客の本音・ニーズ</h3>
          <h4>引き出せた</h4>
          <ul className="bullets good">
            {ev.uncovered_needs.length ? ev.uncovered_needs.map((s, i) => <li key={i}>{s}</li>) : <li className="muted">なし</li>}
          </ul>
          <h4>引き出せなかった</h4>
          <ul className="bullets miss">
            {ev.missed_needs.length ? ev.missed_needs.map((s, i) => <li key={i}>{s}</li>) : <li className="muted">なし</li>}
          </ul>
        </section>
      </div>

      <section className="panel">
        <h3>改善ポイント</h3>
        {ev.improvements.map((imp, i) => (
          <div key={i} className="improvement">
            <blockquote>「{imp.quote}」</blockquote>
            <p>{imp.issue}</p>
            <p className="better">
              <strong>こう言ってみよう:</strong> {imp.better_phrase}
            </p>
          </div>
        ))}
      </section>

      <section className="panel highlight">
        <h3>次回の練習テーマ</h3>
        <p>{ev.next_practice}</p>
      </section>

      <section className="panel">
        <button className="link" onClick={() => setShowTranscript((v) => !v)}>
          {showTranscript ? "会話記録を閉じる" : "会話記録を見る"}
        </button>
        {showTranscript && (
          <div className="transcript">
            {record.transcript.map((l, i) => (
              <p key={i}>
                <strong>{l.speaker === "sales" ? "あなた" : scenario.customer.name}:</strong> {l.text}
              </p>
            ))}
          </div>
        )}
      </section>

      <div className="result-actions">
        <button className="btn ghost" onClick={onBack}>
          シナリオ一覧へ
        </button>
        <button className="btn primary" onClick={onRetry}>
          {record.kind === "real" ? "このシナリオでロープレ練習" : "同じシナリオでもう一度"}
        </button>
      </div>
    </div>
  );
}
