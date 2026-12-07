// claude.ai のプロジェクトでロープレするための「シナリオ集」を、アプリのシナリオから作る。
// 使い方: npm run export:claude-ai （claude-ai/シナリオ集.md を書き換える）
// シナリオを追加・変更したら実行して、できたファイルを claude.ai のプロジェクトに入れ直す。
import { writeFileSync } from "node:fs";
import { PRESET_SCENARIOS, type Scenario } from "../lib/scenarios";

function section(s: Scenario, n: number): string {
  const examples = s.speechExamples?.filter((e) => e.trim()) ?? [];
  return `## シナリオ${n}: ${s.title}

- 分類: ${s.category}
- 概要: ${s.summary}

### 場面カード（練習する人に見せてよい情報）
- あなた（営業）の立場: ${s.userRole}
- ゴール: ${s.goal}
- 相手: ${s.customer.name}
- 状況: ${s.situation}

### 顧客役の設定（練習する人には見せない）
- 人物像: ${s.customer.profile}
- 性格・態度: ${s.customer.personality}
- 最初のひとこと: ${s.openingLine ? `「${s.openingLine}」` : "（なし。営業から話し始める）"}

隠れた情報（自分からは明かさない）:
${s.hiddenInfo || "特になし。人物像から自然に推測して振る舞う。"}
${examples.length ? `\n話し方の見本（実際のお客様の発言。口調・長さ・言葉の濁し方をまねる。そのまま繰り返さない）:\n${examples.map((e) => `- 「${e}」`).join("\n")}\n` : ""}
### 評価の観点
${s.criteria.map((c, i) => `${i + 1}. ${c}`).join("\n")}
`;
}

const list = PRESET_SCENARIOS.map((s, i) => `| ${i + 1} | ${s.title} | ${s.category} | ${s.customer.name} |`).join("\n");

const md = `# 営業ロープレ シナリオ集

> このファイルは \`npm run export:claude-ai\` でアプリのシナリオから自動生成しています。直接書き換えず、lib/scenarios.ts と lib/presets-telesales.ts を直してから生成し直してください。
> 顧客役の「隠れた情報」が入っているので、練習する人はこのファイルを開かないでください（答えが分かってしまいます）。

## 一覧

| 番号 | タイトル | 分類 | 相手 |
|---|---|---|---|
${list}

${PRESET_SCENARIOS.map((s, i) => section(s, i + 1)).join("\n---\n\n")}`;

const out = new URL("../claude-ai/シナリオ集.md", import.meta.url);
writeFileSync(out, md);
console.log(`書き出しました: claude-ai/シナリオ集.md（${PRESET_SCENARIOS.length} シナリオ）`);
