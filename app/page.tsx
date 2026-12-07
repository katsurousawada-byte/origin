"use client";

import { useEffect, useState } from "react";
import type { Evaluation } from "@/lib/evaluation";
import type { TranscriptLine } from "@/lib/prompts";
import { PRESET_SCENARIOS, type Difficulty, type Scenario } from "@/lib/scenarios";
import { loadHistory, saveSession, type SessionRecord } from "@/lib/storage";
import ScenarioPicker from "./components/ScenarioPicker";
import ScenarioEditor from "./components/ScenarioEditor";
import RoleplayChat from "./components/RoleplayChat";
import ResultView from "./components/ResultView";
import LogImporter from "./components/LogImporter";

type View =
  | { kind: "pick" }
  | { kind: "edit"; scenario: Scenario | null; isNew: boolean }
  | { kind: "import-log" }
  | { kind: "chat"; scenario: Scenario; difficulty: Difficulty }
  | { kind: "result"; record: SessionRecord };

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
      </header>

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
