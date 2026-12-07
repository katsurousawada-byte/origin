"use client";

import { useMemo, useRef, useState } from "react";
import type { SessionRecord } from "@/lib/storage";

type Props = {
  history: SessionRecord[];
  onOpenRecord: (record: SessionRecord) => void;
};

const SERIES = {
  roleplay: { label: "ロープレ", color: "var(--series-1)" },
  real: { label: "実際の通話", color: "var(--series-2)" },
} as const;

type Kind = keyof typeof SERIES;

const kindOf = (r: SessionRecord): Kind => (r.kind === "real" ? "real" : "roleplay");
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" });

export default function Dashboard({ history, onOpenRecord }: Props) {
  const [scenarioFilter, setScenarioFilter] = useState("all");

  const scenarioOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of history) m.set(r.scenario.id, r.scenario.title);
    return [...m.entries()];
  }, [history]);

  // 古い順に並べる
  const records = useMemo(
    () =>
      history
        .filter((r) => scenarioFilter === "all" || r.scenario.id === scenarioFilter)
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date)),
    [history, scenarioFilter],
  );

  if (history.length === 0) {
    return (
      <div className="panel center">
        <p>まだ記録がありません。</p>
        <p className="muted small">ロープレを評価まで終えるか、実際の通話を評価すると、ここにスコアの推移と得意・苦手な観点が表示されます。</p>
      </div>
    );
  }

  const scores = records.map((r) => r.evaluation.overall_score);
  const recent = scores.slice(-5);
  const avgRecent = recent.length ? Math.round(recent.reduce((a, b) => a + b, 0) / recent.length) : null;
  const prev = scores.slice(-10, -5);
  const avgPrev = prev.length ? Math.round(prev.reduce((a, b) => a + b, 0) / prev.length) : null;
  const delta = avgRecent !== null && avgPrev !== null ? avgRecent - avgPrev : null;

  return (
    <div className="dashboard viz-root">
      <div className="filter-row">
        <label>
          シナリオ:{" "}
          <select value={scenarioFilter} onChange={(e) => setScenarioFilter(e.target.value)}>
            <option value="all">すべて</option>
            {scenarioOptions.map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="stat-row">
        <Stat label="評価した回数" value={`${records.length}`} unit="回" />
        <Stat
          label="直近5回の平均"
          value={avgRecent === null ? "—" : `${avgRecent}`}
          unit="点"
          note={delta === null ? "比較できる回数がまだありません" : `その前の5回より ${delta >= 0 ? "+" : ""}${delta}点`}
        />
        <Stat label="最高スコア" value={scores.length ? `${Math.max(...scores)}` : "—"} unit="点" />
        <Stat
          label="ゴール達成"
          value={`${records.filter((r) => r.evaluation.goal_achieved === "achieved").length}`}
          unit={`/ ${records.length}回`}
        />
      </div>

      {records.length > 0 && (
        <>
          <section className="panel">
            <h3>総合スコアの推移</h3>
            <ScoreLine records={records} onOpenRecord={onOpenRecord} />
          </section>
          <section className="panel">
            <h3>観点別の平均スコア</h3>
            <p className="muted small">低い順に表示しています。上にあるものが、いま伸ばしどころの観点です。</p>
            <CriteriaBars records={records} />
          </section>
          <section className="panel">
            <h3>最近の改善ポイント</h3>
            <RecurringAdvice records={records} />
          </section>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, unit, note }: { label: string; value: string; unit: string; note?: string }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">
        {value}
        <span className="stat-unit">{unit}</span>
      </div>
      {note && <div className="stat-note">{note}</div>}
    </div>
  );
}

// ---- 折れ線: 総合スコアの推移（ロープレ / 実際の通話の2系列） ----

function ScoreLine({ records, onOpenRecord }: { records: SessionRecord[]; onOpenRecord: (r: SessionRecord) => void }) {
  const W = 760;
  const H = 260;
  const M = { top: 16, right: 24, bottom: 32, left: 40 };
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const n = records.length;
  const x = (i: number) => M.left + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => M.top + ih - (Math.max(0, Math.min(100, v)) / 100) * ih;
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const kinds = (Object.keys(SERIES) as Kind[]).filter((k) => records.some((r) => kindOf(r) === k));
  const points = (k: Kind) => records.map((r, i) => ({ r, i })).filter(({ r }) => kindOf(r) === k);

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setHover(best);
  };

  // 日付ラベルは間引いて最大6個
  const step = Math.max(1, Math.ceil(n / 6));
  const hovered = hover !== null ? records[hover] : null;

  return (
    <div className="chart">
      <div className="legend">
        {kinds.map((k) => (
          <span key={k} className="legend-item">
            <Marker kind={k} cx={7} cy={7} standalone />
            {SERIES[k].label}
          </span>
        ))}
      </div>
      <div className="chart-wrap">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="chart-svg"
          role="img"
          aria-label="総合スコアの推移"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          onClick={() => hovered && onOpenRecord(hovered)}
        >
          {[0, 50, 100].map((v) => (
            <g key={v}>
              <line x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} className="grid" />
              <text x={M.left - 8} y={y(v)} className="axis-label" textAnchor="end" dominantBaseline="middle">
                {v}
              </text>
            </g>
          ))}
          {records.map((r, i) =>
            i % step === 0 || (i === n - 1 && (n - 1) % step >= step / 2) ? (
              <text key={r.id} x={x(i)} y={H - 10} className="axis-label" textAnchor="middle">
                {fmtDate(r.date)}
              </text>
            ) : null,
          )}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + ih} className="crosshair" />}
          {kinds.map((k) => {
            const pts = points(k);
            return (
              <g key={k}>
                {pts.length > 1 && (
                  <polyline
                    points={pts.map(({ r, i }) => `${x(i)},${y(r.evaluation.overall_score)}`).join(" ")}
                    fill="none"
                    stroke={SERIES[k].color}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}
                {pts.map(({ r, i }) => (
                  <Marker key={r.id} kind={k} cx={x(i)} cy={y(r.evaluation.overall_score)} active={hover === i} />
                ))}
              </g>
            );
          })}
          {/* 最新の値だけ直接ラベル */}
          {n > 0 && (
            <text
              x={Math.min(x(n - 1), W - M.right)}
              y={y(records[n - 1].evaluation.overall_score) - 12}
              className="value-label"
              textAnchor="end"
            >
              最新 {records[n - 1].evaluation.overall_score}点
            </text>
          )}
        </svg>
        {hovered && hover !== null && (
          <div
            className="tooltip"
            style={{ left: `${(x(hover) / W) * 100}%`, transform: x(hover) > W * 0.6 ? "translateX(-105%)" : "translateX(8px)" }}
          >
            <div className="tooltip-value">{hovered.evaluation.overall_score}点</div>
            <div className="tooltip-label">
              {SERIES[kindOf(hovered)].label}・{new Date(hovered.date).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" })}
            </div>
            <div className="tooltip-label">{hovered.label ?? hovered.scenario.title}</div>
            <div className="tooltip-hint">クリックで結果を開く</div>
          </div>
        )}
      </div>
      <button className="link" onClick={() => setShowTable((v) => !v)}>
        {showTable ? "表を閉じる" : "表で見る"}
      </button>
      {showTable && (
        <table className="history">
          <thead>
            <tr>
              <th>日時</th>
              <th>種類</th>
              <th>シナリオ／メモ</th>
              <th>スコア</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id}>
                <td>{new Date(r.date).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" })}</td>
                <td>{SERIES[kindOf(r)].label}</td>
                <td>{r.label ?? r.scenario.title}</td>
                <td className="score-cell">{r.evaluation.overall_score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** 系列ごとにマーカーの形も変える（色だけに頼らない）: ロープレ=丸, 実際の通話=ひし形 */
function Marker({ kind, cx, cy, active, standalone }: { kind: Kind; cx: number; cy: number; active?: boolean; standalone?: boolean }) {
  const r = active ? 6 : 4.5;
  const common = { fill: SERIES[kind].color, stroke: "var(--surface-1)", strokeWidth: 2 };
  const shape =
    kind === "roleplay" ? (
      <circle cx={cx} cy={cy} r={r} {...common} />
    ) : (
      <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} transform={`rotate(45 ${cx} ${cy})`} {...common} />
    );
  return standalone ? (
    <svg width={14} height={14} aria-hidden="true">
      {shape}
    </svg>
  ) : (
    shape
  );
}

// ---- 横棒: 観点別の平均スコア ----

function CriteriaBars({ records }: { records: SessionRecord[] }) {
  const rows = useMemo(() => {
    const m = new Map<string, { sum: number; n: number }>();
    for (const r of records)
      for (const c of r.evaluation.criteria) {
        const e = m.get(c.name) ?? { sum: 0, n: 0 };
        e.sum += Math.max(0, Math.min(5, c.score));
        e.n += 1;
        m.set(c.name, e);
      }
    return [...m.entries()]
      .map(([name, { sum, n }]) => ({ name, avg: sum / n, n }))
      .sort((a, b) => a.avg - b.avg)
      .slice(0, 10);
  }, [records]);
  const [hover, setHover] = useState<string | null>(null);

  return (
    <ul className="cbars">
      {rows.map((row) => (
        <li
          key={row.name}
          className={hover === row.name ? "hover" : ""}
          onPointerEnter={() => setHover(row.name)}
          onPointerLeave={() => setHover(null)}
          tabIndex={0}
          onFocus={() => setHover(row.name)}
          onBlur={() => setHover(null)}
        >
          <span className="cbar-name">{row.name}</span>
          <span className="cbar-track">
            <span className="cbar-fill" style={{ width: `${(row.avg / 5) * 100}%` }} />
          </span>
          <span className="cbar-value">{row.avg.toFixed(1)}</span>
          {hover === row.name && <span className="cbar-tip">5点満点中 {row.avg.toFixed(2)}（{row.n}回の評価）</span>}
        </li>
      ))}
    </ul>
  );
}

// ---- くり返し指摘されている改善点（直近の評価から） ----

function RecurringAdvice({ records }: { records: SessionRecord[] }) {
  const latest = records.slice(-5).reverse();
  const items = latest.flatMap((r) =>
    r.evaluation.improvements.slice(0, 1).map((imp) => ({ r, imp })),
  );
  if (items.length === 0) return <p className="muted">まだありません。</p>;
  return (
    <div>
      <p className="muted small">直近{latest.length}回の評価で、それぞれ一番重要とされた改善点です。</p>
      {items.map(({ r, imp }) => (
        <div key={r.id} className="improvement">
          <p className="small muted">
            {fmtDate(r.date)}・{r.label ?? r.scenario.title}
          </p>
          <p>{imp.issue}</p>
          <p className="better">
            <strong>こう言ってみよう:</strong> {imp.better_phrase}
          </p>
        </div>
      ))}
    </div>
  );
}
