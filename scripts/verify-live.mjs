// 本物の Claude API を使った動作確認。ANTHROPIC_API_KEY が必要（少額の API 料金がかかる）。
// 使い方: npm run verify:live
// アプリを起動し、ロープレ数往復・ヒント・評価・ログからのシナリオ生成・実際の通話の評価を順に実行して、
// 返答の中身と所要時間を表示する。明らかな問題（顧客役が長すぎる、AIだと名乗る等）は警告する。
import { spawn } from "node:child_process";

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("ANTHROPIC_API_KEY が設定されていません。");
  process.exit(1);
}

const PORT = 3997;
const BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost" };
// クラウド環境では ANTHROPIC_BASE_URL が別用途で設定されていることがあるので、本物の API に向ける
delete env.ANTHROPIC_BASE_URL;
// スクリプト自体の確認用: にせ API に向けて空運転する
if (process.env.VERIFY_DRY_RUN_BASE_URL) env.ANTHROPIC_BASE_URL = process.env.VERIFY_DRY_RUN_BASE_URL;
delete env.ANTHROPIC_AUTH_TOKEN;
delete env.APP_PASSWORD;

const app = spawn("node_modules/.bin/next", ["start", "-p", String(PORT)], { env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
let appLog = "";
app.stdout.on("data", (d) => (appLog += d));
app.stderr.on("data", (d) => (appLog += d));
const stop = () => {
  try {
    process.kill(-app.pid, "SIGTERM");
  } catch {}
};

const { PRESET_SCENARIOS } = await import("../lib/scenarios.ts");
const warnings = [];
const warn = (m) => {
  warnings.push(m);
  console.log(`  ⚠ ${m}`);
};

const post = async (path, body) => {
  const t = Date.now();
  const res = await fetch(BASE + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await res.text();
  const sec = ((Date.now() - t) / 1000).toFixed(1);
  if (!res.ok) throw new Error(`${path} ${res.status}: ${text}`);
  return { text, sec };
};

function checkCustomerReply(reply) {
  const body = reply.replace("【通話終了】", "");
  if (body.includes("[エラー]")) warn(`エラーが返った: ${body}`);
  if (body.length > 160) warn(`顧客役の返答が長い（${body.length}文字）`);
  if (/AI|アシスタント|ロールプレイ|ロープレ/.test(body)) warn("顧客役が役を外れた可能性");
  if (/^[-*・]|\n[-*・]/.test(body)) warn("顧客役が箇条書きを使った");
}

async function roleplay(scenario, difficulty, salesLines) {
  console.log(`\n## ロープレ: ${scenario.title}（${difficulty}）`);
  if (scenario.openingLine) console.log(`顧客: ${scenario.openingLine}`);
  const messages = [];
  const transcript = scenario.openingLine ? [{ speaker: "customer", text: scenario.openingLine }] : [];
  let hungUp = false;
  for (const line of salesLines) {
    messages.push({ role: "user", content: line });
    transcript.push({ speaker: "sales", text: line });
    console.log(`営業: ${line}`);
    const { text, sec } = await post("/api/chat", { scenario, difficulty, messages });
    console.log(`顧客: ${text}   (${sec}秒)`);
    checkCustomerReply(text);
    hungUp = text.includes("【通話終了】");
    const clean = text.replace("【通話終了】", "").trim();
    messages.push({ role: "assistant", content: clean });
    transcript.push({ speaker: "customer", text: clean });
    if (hungUp) {
      console.log("（顧客が電話を切った）");
      transcript.push({ speaker: "customer", text: "（ここでお客様が電話を切った）" });
      break;
    }
  }
  return { transcript, hungUp };
}

function printEvaluation(ev, sec) {
  console.log(`  総合 ${ev.overall_score}点 / ゴール ${ev.goal_achieved}   (${sec}秒)`);
  console.log(`  講評: ${ev.summary}`);
  for (const c of ev.criteria) console.log(`   - ${c.name}: ${c.score}/5  ${c.comment}`);
  for (const i of ev.improvements) console.log(`  改善: 「${i.quote}」→ ${i.better_phrase}`);
  if (ev.overall_score < 0 || ev.overall_score > 100) warn("総合スコアが0〜100の範囲外");
  if (ev.criteria.some((c) => c.score < 1 || c.score > 5)) warn("観点スコアが1〜5の範囲外");
}

try {
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(BASE);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  const busy = PRESET_SCENARIOS.find((s) => s.id === "preset-ue-busy");
  const positive = PRESET_SCENARIOS.find((s) => s.id === "preset-ue-positive");

  // 1. 下手な営業: 押し続けると切られるか
  const bad = await roleplay(busy, "hard", [
    "お世話になります、株式会社ファイブの佐藤と申します。来年から始まる消費税減税に伴い、店内飲食の売上が下がる予想がされておりますので、弊社ではデリバリーサービスの導入により平均20%の売上増加のお手伝いをさせていただいております。",
    "正直こういったお電話結構来てるかと思うんですけど、減税の対策って何かされてますか？",
    "弊社経由でUber Eatsを導入いただくと、他社と比べて売上の増加率がすごくいいんですね。導入コストも一切かからないので。",
    "すぐ終わりますので、一度詳しいご説明だけでも。",
  ]);
  if (!bad.hungUp) warn("押し続けても顧客役が電話を切らなかった（きびしい設定）");

  // 2. ヒント
  console.log("\n## ヒント");
  const hint = await post("/api/hint", { scenario: busy, difficulty: "hard", transcript: bad.transcript.slice(0, 3) });
  console.log(`  ${JSON.parse(hint.text).hint}   (${hint.sec}秒)`);

  // 3. 評価
  console.log("\n## 評価（下手な営業）");
  const ev1 = await post("/api/evaluate", { scenario: busy, difficulty: "hard", transcript: bad.transcript });
  const e1 = JSON.parse(ev1.text).evaluation;
  printEvaluation(e1, ev1.sec);

  // 4. 上手な営業: アポまで進めるか
  const good = await roleplay(positive, "normal", [
    "お忙しいところ失礼します、株式会社ファイブの佐藤と申します。飲食店さま向けにデリバリー導入のご案内をしておりまして、30秒だけよろしいでしょうか。",
    "ありがとうございます。ちなみに今、デリバリーやテイクアウトは何かされていますか？",
    "そうなんですね。詳しいご説明は専任の担当がお電話だけで10分ほどで済ませますので、ご都合のよい日時を伺えますか？",
    "では明日の15時以降でいかがでしょう。お名前と、このお店のお電話でよろしいか伺ってもよいですか？",
    "ありがとうございます。それでは明日の15時過ぎに、田中様宛てにこちらのお店の番号へ担当からお電話いたします。",
  ]);
  console.log("\n## 評価（上手な営業）");
  const ev2 = await post("/api/evaluate", { scenario: positive, difficulty: "normal", transcript: good.transcript });
  const e2 = JSON.parse(ev2.text).evaluation;
  printEvaluation(e2, ev2.sec);
  if (e2.overall_score <= e1.overall_score) warn("上手な営業のスコアが下手な営業以下になった");

  // 5. ログからシナリオ生成
  console.log("\n## ログからシナリオ生成");
  const gen = await post("/api/generate-scenario", {
    log: "営業: お世話になります、株式会社ファイブの山川と申しまして、オーナー様でよろしいでしょうか。\n顧客: はい。\n営業: 来年から始まる消費税減税に伴い、店内飲食の売上が下がる予想がされておりますので、デリバリーサービスの導入のお手伝いをしております。\n顧客: すいません、デリバリー系はもう全部お断りしているので大丈夫です。\n営業: ちなみにご理由をお伺いしても？\n顧客: もう個人でしているので、店内の方でもいっぱいいっぱいなので。\n営業: 忙しい時間は受付停止もできるんですよ。\n顧客: 大丈夫です、すいません、またお願いします。",
  });
  const s = JSON.parse(gen.text).scenario;
  console.log(`  ${s.title} / 相手: ${s.customer.name}（${s.customer.profile}）   (${gen.sec}秒)`);
  console.log(`  話し方の見本: ${s.speechExamples.slice(0, 3).join(" ／ ")}`);
  console.log(`  評価観点: ${s.criteria.join(" ／ ")}`);

  // 6. 実際の通話の評価（話者ラベルなし）
  console.log("\n## 実際の通話の評価（話者ラベルなし）");
  const call = await post("/api/evaluate-call", {
    scenario: busy,
    rawTranscript:
      "お世話になります\n私株式会社ファイブの山川と申しまして\nお電話口オーナー様でよろしいでしょうか\nはいそうです\n来年から始まる消費税減税に伴い店内飲食の売上が下がる予想がされておりますので\n弊社ではデリバリーサービスの導入により平均20%の売上増加のお手伝いをさせていただいております\n結構です大丈夫です\n正直こういったお電話結構来てるかと思うんですけど\nうちは大丈夫です\nデリバリーとかも何かUberとかされてますか\nやってないです大丈夫です\nはいたくさん聞いた大丈夫です\nうちは店内の人がメインなので\n分かりましたまたお願いいたします",
  });
  const c = JSON.parse(call.text);
  printEvaluation(c.evaluation, call.sec);
  console.log("  整えた会話記録（先頭4行）:");
  for (const l of c.transcript.slice(0, 4)) console.log(`   ${l.speaker === "sales" ? "営業" : "顧客"}: ${l.text}`);
  if (c.transcript[0]?.speaker !== "sales") warn("話者の判別が怪しい（最初の発言が営業になっていない）");
} catch (e) {
  console.error(`\n✗ 失敗: ${e.message}`);
  if (appLog) console.error(appLog.slice(-2000));
  warnings.push(e.message);
  process.exitCode = 1;
} finally {
  stop();
}

console.log(warnings.length ? `\n警告 ${warnings.length} 件（上を確認）` : "\n✓ 問題は見つかりませんでした");
