"use client";

import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { EvaluationSchema } from "@/lib/evaluation";
import { DIFFICULTY_LABELS, DifficultySchema, ScenarioSchema, type Difficulty, type Scenario } from "@/lib/scenarios";
import {
  applyImport,
  buildExport,
  deleteCustomScenario,
  deleteSession,
  loadCustomScenarios,
  type SessionRecord,
} from "@/lib/storage";

const ImportSchema = z.object({
  app: z.literal("sales-roleplay"),
  scenarios: z.array(ScenarioSchema),
  history: z.array(
    z.object({
      id: z.string(),
      date: z.string(),
      scenario: ScenarioSchema,
      difficulty: DifficultySchema,
      transcript: z.array(z.object({ speaker: z.enum(["sales", "customer"]), text: z.string() })),
      evaluation: EvaluationSchema,
      kind: z.enum(["roleplay", "real"]).optional(),
      label: z.string().max(200).optional(),
    }),
  ),
});

type Props = {
  presets: Scenario[];
  history: SessionRecord[];
  onStart: (scenario: Scenario, difficulty: Difficulty) => void;
  onCreate: () => void;
  onCreateFromLog: () => void;
  onEdit: (scenario: Scenario) => void;
  onOpenRecord: (record: SessionRecord) => void;
  onHistoryChange: () => void;
};

export default function ScenarioPicker(props: Props) {
  const [custom, setCustom] = useState<Scenario[]>([]);
  const [selected, setSelected] = useState<Scenario | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>("normal");

  const fileRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => setCustom(loadCustomScenarios()), []);

  const exportData = () => {
    const includeHistory =
      props.history.length > 0 && confirm("練習履歴も含めますか？\n（OK: シナリオ＋履歴 / キャンセル: シナリオのみ）");
    const blob = new Blob([JSON.stringify(buildExport(includeHistory), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `roleplay-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importData = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = ImportSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) throw new Error("形式が正しくありません");
      // カスタムシナリオとして扱うため、IDの接頭辞をそろえる
      const scenarios = parsed.data.scenarios.map((s) => ({
        ...s,
        id: s.id.startsWith("custom-") ? s.id : `custom-${s.id}`,
      }));
      const n = applyImport(scenarios, parsed.data.history);
      setCustom(loadCustomScenarios());
      props.onHistoryChange();
      setNotice({ ok: true, text: `シナリオ ${n.scenarios} 件、履歴 ${n.history} 件を取り込みました。` });
    } catch (e) {
      setNotice({ ok: false, text: `取り込めませんでした: ${e instanceof Error ? e.message : "不明なエラー"}` });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const all = [...custom, ...props.presets];

  return (
    <div className="picker">
      <section>
        <div className="section-head">
          <h2>1. シナリオを選ぶ</h2>
          <div className="head-actions">
            <button className="btn primary" onClick={props.onCreateFromLog}>
              実際のログから作成
            </button>
            <button className="btn ghost" onClick={props.onCreate}>
              ＋ 手入力で作成
            </button>
            <button className="btn ghost" onClick={exportData}>
              エクスポート
            </button>
            <button className="btn ghost" onClick={() => fileRef.current?.click()}>
              インポート
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => importData(e.target.files?.[0])}
            />
          </div>
        </div>
        {notice && <p className={notice.ok ? "success" : "error"}>{notice.text}</p>}
        <div className="card-grid">
          {all.map((s) => {
            const isCustom = s.id.startsWith("custom-");
            return (
              <div
                key={s.id}
                role="button"
                tabIndex={0}
                className={`scenario-card ${selected?.id === s.id ? "selected" : ""}`}
                onClick={() => setSelected(s)}
                onKeyDown={(e) => e.key === "Enter" && setSelected(s)}
              >
                <span className={`tag ${isCustom ? "tag-custom" : ""}`}>{s.category}</span>
                <h3>{s.title}</h3>
                <p>{s.summary}</p>
                <p className="muted small">相手: {s.customer.name}</p>
                {isCustom && (
                  <div className="card-actions" onClick={(e) => e.stopPropagation()}>
                    <button className="link" onClick={() => props.onEdit(s)}>
                      編集
                    </button>
                    <button
                      className="link danger"
                      onClick={() => {
                        if (!confirm(`「${s.title}」を削除しますか？`)) return;
                        deleteCustomScenario(s.id);
                        setCustom(loadCustomScenarios());
                        if (selected?.id === s.id) setSelected(null);
                      }}
                    >
                      削除
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className={`start-panel ${selected ? "" : "disabled"}`}>
        <h2>2. 難易度を選んでスタート</h2>
        {selected ? (
          <div className="brief">
            <h3>{selected.title}</h3>
            <dl>
              <dt>あなたの立場</dt>
              <dd>{selected.userRole}</dd>
              <dt>ゴール</dt>
              <dd>{selected.goal}</dd>
              <dt>相手</dt>
              <dd>
                {selected.customer.name} — {selected.customer.profile}
              </dd>
              {selected.situation && (
                <>
                  <dt>状況</dt>
                  <dd>{selected.situation}</dd>
                </>
              )}
            </dl>
          </div>
        ) : (
          <p className="muted">上のシナリオをクリックしてください。</p>
        )}
        <div className="start-row">
          <div className="segmented">
            {(Object.keys(DIFFICULTY_LABELS) as Difficulty[]).map((d) => (
              <button key={d} className={difficulty === d ? "active" : ""} onClick={() => setDifficulty(d)}>
                {DIFFICULTY_LABELS[d]}
              </button>
            ))}
          </div>
          <button
            className="btn primary"
            disabled={!selected}
            onClick={() => selected && props.onStart(selected, difficulty)}
          >
            ロープレ開始 →
          </button>
        </div>
      </section>

      {props.history.length > 0 && (
        <section>
          <h2>これまでの練習</h2>
          <table className="history">
            <thead>
              <tr>
                <th>日時</th>
                <th>シナリオ</th>
                <th>難易度</th>
                <th>スコア</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {props.history.map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.date).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" })}</td>
                  <td>
                    {r.kind === "real" && <span className="tag tag-real">実際の通話</span>} {r.label ?? r.scenario.title}
                  </td>
                  <td>{r.kind === "real" ? "—" : DIFFICULTY_LABELS[r.difficulty]}</td>
                  <td className="score-cell">{r.evaluation.overall_score}</td>
                  <td className="row-actions">
                    <button className="link" onClick={() => props.onOpenRecord(r)}>
                      結果を見る
                    </button>
                    <button
                      className="link danger"
                      onClick={() => {
                        deleteSession(r.id);
                        props.onHistoryChange();
                      }}
                    >
                      削除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
