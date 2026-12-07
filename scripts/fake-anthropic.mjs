// テスト用の「にせ Claude API」サーバー。
// 本物の API キーなしで、アプリのサーバー側（SDK の呼び出し・ストリーミング・構造化出力の受け取り）を
// 端から端まで動かすために使う。受け取ったリクエストは requests に記録し、テストで中身を確かめる。
import http from "node:http";

export const requests = [];

const EVALUATION = {
  overall_score: 64,
  goal_achieved: "partial",
  summary: "名乗りは簡潔でしたが、断られた理由を聞かずに説明を続けてしまいました。",
  criteria: [
    { name: "冒頭の名乗りと用件の簡潔さ（15秒以内）", score: 4, comment: "会社名と用件を短く伝えられた。" },
    { name: "相手の状況・断る理由のヒアリング", score: 2, comment: "理由を聞く前に説明に戻った。" },
    { name: "相手の理由に合わせた切り返し", score: 3, comment: "受付停止の話は良かった。" },
    { name: "説明の正確さ・誠実さ", score: 4, comment: "誇張はなかった。" },
    { name: "アポ（日時・名前・連絡先）の確定", score: 2, comment: "日時を提案していない。" },
  ],
  strengths: ["名乗りが聞き取りやすかった"],
  improvements: [
    {
      quote: "お世話になります、株式会社ファイブの佐藤です。",
      issue: "用件に入るのが遅い",
      better_phrase: "飲食店さま向けにデリバリーのご案内で、30秒だけよろしいですか？",
    },
  ],
  uncovered_needs: ["昼は忙しい"],
  missed_needs: ["雨の日は暇"],
  next_practice: "断られたら、まず理由を一つ聞いてみましょう。",
};

const SCENARIO = {
  title: "テスト用シナリオ",
  category: "Uber Eats テレアポ",
  summary: "テストで生成されたシナリオ",
  userRole: "テレアポ担当",
  goal: "アポを取る",
  customer: { name: "店主", profile: "定食屋の店主", personality: "せっかち" },
  situation: "昼過ぎの電話",
  hiddenInfo: "・雨の日は暇",
  openingLine: "はい、〇〇食堂です。",
  speechExamples: ["大丈夫です", "要件をお願いします"],
  criteria: ["名乗り", "ヒアリング", "アポ"],
};

function systemText(body) {
  return typeof body.system === "string" ? body.system : (body.system ?? []).map((b) => b.text).join("");
}

function lastUserText(body) {
  const last = [...body.messages].reverse().find((m) => m.role === "user");
  if (!last) return "";
  return typeof last.content === "string" ? last.content : last.content.map((b) => b.text ?? "").join("");
}

/** リクエストの中身から、どの機能の呼び出しかを見分けて返答を作る */
function replyFor(body) {
  const system = systemText(body);
  if (system.includes("営業トレーナー")) {
    const real = lastUserText(body).includes("実際にお客様と話した通話");
    return JSON.stringify(
      real
        ? {
            ...EVALUATION,
            transcript: [
              { speaker: "sales", text: "お世話になります、株式会社ファイブの佐藤です。" },
              { speaker: "customer", text: "大丈夫です。" },
            ],
          }
        : EVALUATION,
    );
  }
  if (system.includes("営業研修の設計者")) return JSON.stringify(SCENARIO);
  if (system.includes("営業コーチ")) return "ねらい: 断られた理由を聞く。\n例: 「ちなみに、何か理由がおありですか？」";
  // 顧客役
  const user = lastUserText(body);
  if (user.includes("テスト:切る")) return "すいません、忙しいので。失礼します。【通話終了】";
  return "はい、どういったご用件でしょうか。";
}

function sse(res, events) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  for (const [event, data] of events) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  res.end();
}

function message(body, text) {
  return {
    id: `msg_test_${requests.length}`,
    type: "message",
    role: "assistant",
    model: body.model,
    content: [{ type: "text", text }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 100, output_tokens: 50 },
  };
}

export function startFakeAnthropic(port = 0) {
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.method !== "POST" || !req.url.startsWith("/v1/messages")) {
        res.writeHead(404).end();
        return;
      }
      const body = JSON.parse(raw);
      requests.push({ url: req.url, headers: req.headers, body });
      const text = replyFor(body);

      if (!body.stream) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(message(body, text)));
        return;
      }
      // ストリーミング: 本物と同じ順番でイベントを送る。テキストは数文字ずつに分ける
      const start = message(body, "");
      start.content = [];
      start.stop_reason = null;
      const chunks = text.match(/[\s\S]{1,8}/g) ?? [];
      sse(res, [
        ["message_start", { type: "message_start", message: start }],
        ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
        ...chunks.map((t) => [
          "content_block_delta",
          { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: t } },
        ]),
        ["content_block_stop", { type: "content_block_stop", index: 0 }],
        ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 50 } }],
        ["message_stop", { type: "message_stop" }],
      ]);
    });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
