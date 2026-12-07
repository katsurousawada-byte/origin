"use client";

import type { Evaluation } from "./evaluation";
import type { TranscriptLine } from "./prompts";
import type { Difficulty, Scenario } from "./scenarios";

export type SessionRecord = {
  id: string;
  date: string;
  scenario: Scenario;
  difficulty: Difficulty;
  transcript: TranscriptLine[];
  evaluation: Evaluation;
  /** roleplay: AIとのロープレ / real: 実際の通話の評価。古いデータには無いので roleplay とみなす */
  kind?: "roleplay" | "real";
  /** 実際の通話の評価で、任意で付けるメモ（担当者名など） */
  label?: string;
};

const CUSTOM_KEY = "roleplay.customScenarios";
const HISTORY_KEY = "roleplay.history";

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  window.localStorage.setItem(key, JSON.stringify(value));
}

export const loadCustomScenarios = () => read<Scenario[]>(CUSTOM_KEY, []);

export function saveCustomScenario(s: Scenario) {
  const list = loadCustomScenarios().filter((x) => x.id !== s.id);
  write(CUSTOM_KEY, [s, ...list]);
}

export function deleteCustomScenario(id: string) {
  write(
    CUSTOM_KEY,
    loadCustomScenarios().filter((x) => x.id !== id),
  );
}

export const loadHistory = () => read<SessionRecord[]>(HISTORY_KEY, []);

export function saveSession(r: SessionRecord) {
  write(HISTORY_KEY, [r, ...loadHistory()].slice(0, 200));
}

export function deleteSession(id: string) {
  write(
    HISTORY_KEY,
    loadHistory().filter((x) => x.id !== id),
  );
}

// ---- エクスポート / インポート（チームでの共有用） ----

export type ExportBundle = {
  app: "sales-roleplay";
  version: 1;
  exportedAt: string;
  scenarios: Scenario[];
  history: SessionRecord[];
};

export function buildExport(includeHistory: boolean): ExportBundle {
  return {
    app: "sales-roleplay",
    version: 1,
    exportedAt: new Date().toISOString(),
    scenarios: loadCustomScenarios(),
    history: includeHistory ? loadHistory() : [],
  };
}

/** 取り込んだ件数を返す。同じIDのものは上書きする。 */
export function applyImport(
  scenarios: Scenario[],
  history: SessionRecord[],
): { scenarios: number; history: number } {
  const ids = new Set(scenarios.map((s) => s.id));
  write(CUSTOM_KEY, [...scenarios, ...loadCustomScenarios().filter((s) => !ids.has(s.id))]);

  const hids = new Set(history.map((h) => h.id));
  const merged = [...history, ...loadHistory().filter((h) => !hids.has(h.id))]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 200);
  write(HISTORY_KEY, merged);
  return { scenarios: scenarios.length, history: history.length };
}
