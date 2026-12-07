"use client";

import { useEffect, useState } from "react";
import type { Evaluation } from "@/lib/evaluation";
import type { TranscriptLine } from "@/lib/prompts";
import { PRESET_SCENARIOS, type Difficulty, type Scenario } from "@/lib/scenarios";
import { loadCustomScenarios, loadHistory, saveSession, type SessionRecord } from "@/lib/storage";
import ScenarioPicker from "./components/ScenarioPicker";
import ScenarioEditor from "./components/ScenarioEditor";
import RoleplayChat from "./components/RoleplayChat";
import ResultView from "./components/ResultView";
import LogImporter from "./components/LogImporter";
import RealCallEvaluator from "./components/RealCallEvaluator";
import Dashboard from "./components/Dashboard";

type View =
  | { kind: "pick" }
  | { kind: "edit"; scenario: Scenario | null; isNew: boolean }
  | { kind: "import-log" }
  | { kind: "chat"; scenario: Scenario; difficulty: Difficulty }
  | { kind: "result"; record: SessionRecord }
  | { kind: "real-call" }
  | { kind: "dashboard" };

const TABS = [
  { kind: "pick", label: "練習する" },
  { kind: "real-call", label: "実際の通話を評価" },
  { kind: "dashboard", label: "成長記録" },
] as const;

function tabOf(view: View): (typeof TABS)[number]["kind"] {
  if (view.kind === "real-call" || view.kind === "dashboard") return view.kind;
  if (view.kind === "result" && view.record.kind === "real") return "real-call";
  return "pick";
}

export default function Home() {
  const [view, setView] = useState<View>({ kind: "pick" });
  const [history, setHistory] = useState<SessionRecord[]>([]);

  useEffect(() => setHistory(loadHistory()), [view]);

  return (
    <main className="container">
      <header className="app-header">
        <button className="logo" onClick={() => setView({ kind: "pick" })}>
          営業ロープレ <span>AI</span>
        </button>
        <p className="tagline">AIが顧客役を演じます。本番さながらの練習と、終了後のフィードバックで営業力を鍛えましょう。</p>
        <nav className="tabs">
          {TABS.map((t) => (
            <button
              key={t.kind}
              className={tabOf(view) === t.kind ? "active" : ""}
              onClick={() => {
                if (view.kind === "chat" && !confirm("ロープレを中断して移動しますか？")) return;
                setView({ kind: t.kind });
              }}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      {view.kind === "real-call" && (
        <RealCallEvaluator
          scenarios={[...loadCustomScenarios(), ...PRESET_SCENARIOS]}
          onCancel={() => setView({ kind: "pick" })}
          onEvaluated={({ scenario, label, transcript, evaluation }) => {
            const record: SessionRecord = {
              id: `r-${Date.now()}`,
              date: new Date().toISOString(),
              scenario,
              difficulty: "normal",
              transcript,
              evaluation,
              kind: "real",
              label: label || undefined,
            };
            saveSession(record);
            setView({ kind: "result", record });
          }}
        />
      )}

      {view.kind === "dashboard" && (
        <Dashboard history={history} onOpenRecord={(record) => setView({ kind: "result", record })} />
      )}

      {view.kind === "pick" && (
        <ScenarioPicker
          presets={PRESET_SCENARIOS}
          history={history}
          onStart={(scenario, difficulty) => setView({ kind: "chat", scenario, difficulty })}
          onCreate={() => setView({ kind: "edit", scenario: null, isNew: true })}
          onCreateFromLog={() => setView({ kind: "import-log" })}
          onEdit={(scenario) => setView({ kind: "edit", scenario, isNew: false })}
          onOpenRecord={(record) => setView({ kind: "result", record })}
          onHistoryChange={() => setHistory(loadHistory())}
        />
      )}

      {view.kind === "edit" && (
        <ScenarioEditor
          key={view.scenario?.id ?? "new"}
          initial={view.scenario}
          isNew={view.isNew}
          onCancel={() => setView({ kind: "pick" })}
          onSaved={() => setView({ kind: "pick" })}
        />
      )}

      {view.kind === "import-log" && (
        <LogImporter
          onCancel={() => setView({ kind: "pick" })}
          onGenerated={(scenario) => setView({ kind: "edit", scenario, isNew: true })}
        />
      )}

      {view.kind === "chat" && (
        <RoleplayChat
          key={view.scenario.id + view.difficulty}
          scenario={view.scenario}
          difficulty={view.difficulty}
          onQuit={() => setView({ kind: "pick" })}
          onEvaluated={(transcript: TranscriptLine[], evaluation: Evaluation) => {
            const record: SessionRecord = {
              id: `s-${Date.now()}`,
              date: new Date().toISOString(),
              scenario: view.scenario,
              difficulty: view.difficulty,
              transcript,
              evaluation,
            };
            saveSession(record);
            setView({ kind: "result", record });
          }}
        />
      )}

      {view.kind === "result" && (
        <ResultView
          record={view.record}
          onRetry={() =>
            setView({ kind: "chat", scenario: view.record.scenario, difficulty: view.record.difficulty })
          }
          onBack={() => setView({ kind: "pick" })}
        />
      )}
    </main>
  );
}
