// API の結合テスト。にせ Claude API サーバーを立て、ビルド済みのアプリをそこにつないで動かす。
// 使い方: npm test （先に next build が走る）
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { startFakeAnthropic, requests } from "./fake-anthropic.mjs";

const APP_PORT = 3999;
const BASE = `http://127.0.0.1:${APP_PORT}`;
const PASSWORD = "test-password";
const AUTH = { Authorization: `Basic ${Buffer.from(`user:${PASSWORD}`).toString("base64")}` };

const fake = await startFakeAnthropic();
const fakeUrl = `http://127.0.0.1:${fake.address().port}`;

// detached: 終了時にプロセスグループごと止めて、next-server が残らないようにする
const app = spawn("node_modules/.bin/next", ["start", "-p", String(APP_PORT)], {
  detached: true,
  env: {
    ...process.env,
    ANTHROPIC_API_KEY: "test-key",
    ANTHROPIC_AUTH_TOKEN: "",
    ANTHROPIC_BASE_URL: fakeUrl,
    APP_PASSWORD: PASSWORD,
    NO_PROXY: "127.0.0.1,localhost",
    no_proxy: "127.0.0.1,localhost",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let appLog = "";
app.stdout.on("data", (d) => (appLog += d));
app.stderr.on("data", (d) => (appLog += d));

const { PRESET_SCENARIOS } = await import("../lib/scenarios.ts");
const scenario = PRESET_SCENARIOS[0];

async function waitForApp() {
  if (app.exitCode !== null) throw new Error(`アプリが起動直後に終了しました\n${appLog}`);
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(BASE);
      return;
    } catch {
      if (app.exitCode !== null) throw new Error(`アプリが終了しました（ポート ${APP_PORT} が使用中かもしれません）\n${appLog}`);
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error(`アプリが起動しませんでした\n${appLog}`);
}

const post = (path, body, headers = AUTH) =>
  fetch(BASE + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

/** Claude への1回の呼び出しが、決めた設定で送られているか */
function assertClaudeCall(req, { effort }) {
  assert.equal(req.body.model, "claude-opus-5-5");
  assert.equal(req.body.fallbacks, "default", "拒否時のフォールバックが有効");
  assert.match(String(req.headers["anthropic-beta"]), /server-side-fallback-2026-07-01/);
  assert.equal(req.body.output_config?.effort, effort);
  assert.equal(req.body.thinking, undefined, "thinking は送らない（Opus 5.5 は常に adaptive）");
  assert.equal(req.body.temperature, undefined, "temperature は送らない");
}

test("パスワードなしは 401、正しいパスワードは 200", async () => {
  assert.equal((await fetch(BASE)).status, 401);
  assert.equal((await fetch(BASE, { headers: { Authorization: "Basic " + Buffer.from("u:wrong").toString("base64") } })).status, 401);
  assert.equal((await fetch(BASE, { headers: AUTH })).status, 200);
  assert.equal((await post("/api/chat", {}, {})).status, 401, "API もパスワードで守られている");
});

test("chat: 顧客役の返答がストリーミングで返る", async () => {
  requests.length = 0;
  const res = await post("/api/chat", {
    scenario,
    difficulty: "hard",
    messages: [{ role: "user", content: "お世話になります、株式会社ファイブの佐藤です。" }],
  });
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "はい、どういったご用件でしょうか。");
  const req = requests[0];
  assertClaudeCall(req, { effort: "low" });
  assert.equal(req.body.stream, true);
  assert.deepEqual(req.body.cache_control, { type: "ephemeral" }, "会話履歴をキャッシュする");
  assert.match(req.body.system, new RegExp(scenario.customer.name), "顧客の人物像がシステムプロンプトに入る");
  assert.match(req.body.system, /手ごわい顧客/, "難易度が反映される");
  assert.match(req.body.system, /話し方の見本/, "実際の発言例が入る");
  assert.match(req.body.system, /【通話終了】/, "電話を切る合図の説明が入る");
});

test("chat: 電話を切ると合図が付いて返る", async () => {
  const res = await post("/api/chat", {
    scenario,
    difficulty: "normal",
    messages: [{ role: "user", content: "テスト:切る" }],
  });
  assert.match(await res.text(), /【通話終了】$/);
});

test("chat: 不正な入力は 400", async () => {
  assert.equal((await post("/api/chat", { scenario, difficulty: "normal", messages: [] })).status, 400);
  assert.equal(
    (await post("/api/chat", { scenario, difficulty: "normal", messages: [{ role: "assistant", content: "x" }] })).status,
    400,
    "営業側の発言から始まらない会話は受け付けない",
  );
  assert.equal((await post("/api/chat", { scenario: { ...scenario, title: "" }, difficulty: "normal", messages: [{ role: "user", content: "x" }] })).status, 400);
});

test("evaluate: 構造化された評価が返る", async () => {
  requests.length = 0;
  const res = await post("/api/evaluate", {
    scenario,
    difficulty: "normal",
    transcript: [
      { speaker: "customer", text: "はい、お電話ありがとうございます。" },
      { speaker: "sales", text: "お世話になります、株式会社ファイブの佐藤です。" },
    ],
  });
  assert.equal(res.status, 200);
  const { evaluation } = await res.json();
  assert.equal(evaluation.overall_score, 64);
  assert.equal(evaluation.criteria.length, 5);
  const req = requests[0];
  assertClaudeCall(req, { effort: "high" });
  assert.equal(req.body.output_config.format.type, "json_schema", "構造化出力を使う");
  assert.match(req.body.messages[0].content, /顧客の隠れた情報/);
  assert.match(req.body.system, /誠実さ/);
});

test("evaluate: 営業の発言がなければ 400", async () => {
  const res = await post("/api/evaluate", { scenario, difficulty: "normal", transcript: [{ speaker: "customer", text: "はい" }] });
  assert.equal(res.status, 400);
});

test("evaluate-call: 実際の通話を評価し、整えた会話記録も返る", async () => {
  requests.length = 0;
  const res = await post("/api/evaluate-call", {
    scenario,
    rawTranscript: "お世話になります、株式会社ファイブの佐藤です。\n大丈夫です。\n失礼します。",
  });
  assert.equal(res.status, 200);
  const { evaluation, transcript } = await res.json();
  assert.equal(evaluation.overall_score, 64);
  assert.equal(evaluation.transcript, undefined, "会話記録は評価とは別に返す");
  assert.equal(transcript.length, 2);
  const req = requests[0];
  assertClaudeCall(req, { effort: "high" });
  assert.equal(req.body.stream, true, "長い出力に備えてストリーミング");
  assert.ok(req.body.output_config.format.schema.properties.transcript, "スキーマに会話記録がある");
  assert.doesNotMatch(req.body.messages[0].content, /顧客の隠れた情報/, "実際の通話では架空の隠れ情報を使わない");
});

test("generate-scenario: ログからシナリオを作る", async () => {
  requests.length = 0;
  const res = await post("/api/generate-scenario", { log: "営業: お世話になります。\n顧客: 大丈夫です、要件をお願いします。" });
  assert.equal(res.status, 200);
  const { scenario: s } = await res.json();
  assert.equal(s.title, "テスト用シナリオ");
  assert.match(s.id, /^custom-/);
  assert.deepEqual(s.speechExamples, ["大丈夫です", "要件をお願いします"]);
  assertClaudeCall(requests[0], { effort: "high" });
  assert.match(requests[0].body.system, /架空のものに置き換えて/, "個人情報を伏せる指示がある");
});

test("hint: コーチのヒントが返り、隠れ情報は渡さない", async () => {
  requests.length = 0;
  const res = await post("/api/hint", {
    scenario,
    difficulty: "normal",
    transcript: [{ speaker: "sales", text: "お世話になります。" }],
  });
  assert.equal(res.status, 200);
  assert.match((await res.json()).hint, /ねらい/);
  assertClaudeCall(requests[0], { effort: "low" });
  const sent = JSON.stringify(requests[0].body);
  assert.ok(!sent.includes(scenario.hiddenInfo.slice(0, 20)), "顧客の隠れた情報はコーチに渡さない");
});

let failed = 0;
try {
  await waitForApp();
  for (const t of tests) {
    try {
      await t.fn();
      console.log(`✓ ${t.name}`);
    } catch (e) {
      failed++;
      console.log(`✗ ${t.name}\n  ${e.message}`);
    }
  }
} finally {
  try {
    process.kill(-app.pid, "SIGTERM");
  } catch {
    // すでに終了している
  }
  fake.close();
}
console.log(failed ? `\n${failed} 件失敗` : `\nすべて成功（${tests.length} 件）`);
process.exit(failed ? 1 : 0);
