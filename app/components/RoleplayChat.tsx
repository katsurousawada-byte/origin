"use client";

import { useEffect, useRef, useState } from "react";
import type { Evaluation } from "@/lib/evaluation";
import { stripHangup, type TranscriptLine } from "@/lib/prompts";
import { DIFFICULTY_LABELS, type Difficulty, type Scenario } from "@/lib/scenarios";

type Msg = { role: "user" | "assistant"; content: string };

// ---- 音声（ブラウザ標準の Web Speech API。Chrome / Edge / Safari で動作） ----

type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
};

function createRecognition(): RecognitionLike | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, (new () => RecognitionLike) | undefined>;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

function speak(text: string) {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  // （腕を組む）のような動作描写は読み上げない
  const spoken = text.replace(/[（(][^）)]*[）)]/g, "").trim();
  if (!spoken) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(spoken);
  u.lang = "ja-JP";
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith("ja"));
  if (voice) u.voice = voice;
  u.rate = 1.05;
  window.speechSynthesis.speak(u);
}

type Props = {
  scenario: Scenario;
  difficulty: Difficulty;
  onQuit: () => void;
  onEvaluated: (transcript: TranscriptLine[], evaluation: Evaluation) => void;
};

export default function RoleplayChat({ scenario, difficulty, onQuit, onEvaluated }: Props) {
  const [messages, setMessages] = useState<Msg[]>(
    scenario.openingLine ? [{ role: "assistant", content: scenario.openingLine }] : [],
  );
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showBrief, setShowBrief] = useState(true);
  const [hint, setHint] = useState<string | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [speakOn, setSpeakOn] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const inputBaseRef = useRef("");
  const [hungUp, setHungUp] = useState(false);
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (hungUp || evaluating) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [hungUp, evaluating]);

  useEffect(() => {
    setVoiceSupported(createRecognition() !== null);
    return () => {
      recognitionRef.current?.stop();
      window.speechSynthesis?.cancel();
    };
  }, []);

  const toggleMic = () => {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const rec = createRecognition();
    if (!rec) return;
    rec.lang = "ja-JP";
    rec.continuous = true;
    rec.interimResults = true;
    inputBaseRef.current = input ? input + " " : "";
    rec.onresult = (e) => {
      let finalText = "";
      let interim = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      setInput(inputBaseRef.current + finalText + interim);
    };
    rec.onend = () => setListening(false);
    rec.onerror = (e) => {
      if (e.error === "not-allowed") setError("マイクの使用が許可されていません。ブラウザの設定を確認してください。");
      setListening(false);
    };
    recognitionRef.current = rec;
    window.speechSynthesis?.cancel();
    rec.start();
    setListening(true);
  };

  const toTranscript = (msgs: Msg[]): TranscriptLine[] =>
    msgs
      .filter((m) => m.content.trim())
      .map((m) => ({ speaker: m.role === "user" ? "sales" : "customer", text: m.content }));

  const askHint = async () => {
    setHintLoading(true);
    setHint(null);
    try {
      const res = await fetch("/api/hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario, difficulty, transcript: toTranscript(messages) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "ヒントを取得できませんでした");
      setHint(data.hint);
    } catch (e) {
      setHint(e instanceof Error ? e.message : "ヒントを取得できませんでした");
    } finally {
      setHintLoading(false);
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text || streaming || evaluating) return;
    if (listening) recognitionRef.current?.stop();
    setError(null);
    setHint(null);
    setInput("");

    const next: Msg[] = [...messages, { role: "user", content: text }];
    setMessages([...next, { role: "assistant", content: "" }]);
    setStreaming(true);

    // 顧客の第一声はシステムプロンプト側で扱うので、APIには営業側の発言から送る
    const apiMessages = next[0]?.role === "assistant" ? next.slice(1) : next;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario, difficulty, messages: apiMessages }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? `通信エラー (${res.status})`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        setMessages([...next, { role: "assistant", content: stripHangup(acc).text }]);
      }
      const { text: reply, hungUp: ended } = stripHangup(acc);
      if (!reply.trim()) {
        setMessages([...next, { role: "assistant", content: ended ? "（電話が切れた）" : "……" }]);
      } else {
        setMessages([...next, { role: "assistant", content: reply }]);
        if (speakOn && !reply.includes("[エラー]")) speak(reply);
      }
      if (ended) {
        setHungUp(true);
        setNow(Date.now());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "通信エラー");
      // 失敗した発言は入力欄に戻す
      setMessages(messages);
      setInput(text);
    } finally {
      setStreaming(false);
      inputRef.current?.focus();
    }
  };

  const elapsed = Math.floor((now - startedAt) / 1000);
  const firstSales = messages.find((m) => m.role === "user")?.content ?? "";
  // 話す速さを1秒あたり約7文字として、冒頭トークの長さを見積もる
  const openingSeconds = firstSales ? Math.round(firstSales.replace(/\s/g, "").length / 7) : null;

  const finish = async () => {
    if (listening) recognitionRef.current?.stop();
    window.speechSynthesis?.cancel();
    const transcript = toTranscript(messages);
    if (hungUp) transcript.push({ speaker: "customer", text: "（ここでお客様が電話を切った）" });
    if (!transcript.some((l) => l.speaker === "sales")) {
      setError("まだ営業側の発言がありません。");
      return;
    }
    setEvaluating(true);
    setError(null);
    try {
      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario, difficulty, transcript }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `評価に失敗しました (${res.status})`);
      onEvaluated(transcript, data.evaluation as Evaluation);
    } catch (e) {
      setError(e instanceof Error ? e.message : "評価に失敗しました");
      setEvaluating(false);
    }
  };

  const salesTurns = messages.filter((m) => m.role === "user").length;

  return (
    <div className="chat-layout">
      <aside className={`chat-brief ${showBrief ? "" : "collapsed"}`}>
        <button className="link" onClick={() => setShowBrief((v) => !v)}>
          {showBrief ? "設定を隠す" : "設定を表示"}
        </button>
        {showBrief && (
          <>
            <h3>{scenario.title}</h3>
            <span className="tag">難易度: {DIFFICULTY_LABELS[difficulty]}</span>
            <dl>
              <dt>あなたの立場</dt>
              <dd>{scenario.userRole}</dd>
              <dt>ゴール</dt>
              <dd>{scenario.goal}</dd>
              <dt>相手</dt>
              <dd>
                {scenario.customer.name} — {scenario.customer.profile}
              </dd>
              {scenario.situation && (
                <>
                  <dt>状況</dt>
                  <dd>{scenario.situation}</dd>
                </>
              )}
            </dl>
          </>
        )}
      </aside>

      <section className="chat">
        <div className="call-bar">
          <span className={`call-status ${hungUp ? "ended" : "live"}`}>{hungUp ? "通話終了" : "通話中"}</span>
          <span className="call-time">
            {String(Math.floor(elapsed / 60)).padStart(2, "0")}:{String(elapsed % 60).padStart(2, "0")}
          </span>
          {openingSeconds !== null && (
            <span className={`opening ${openingSeconds > 15 ? "long" : "ok"}`} title="最初の発言の長さ（1秒あたり約7文字で計算した目安）">
              冒頭トーク 約{openingSeconds}秒{openingSeconds > 15 ? "（長め。15秒以内が目安）" : ""}
            </span>
          )}
        </div>
        <div className="messages">
          {messages.length === 0 && (
            <p className="muted center">あなたから話しかけてください。{scenario.customer.name}が応答します。</p>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`bubble-row ${m.role}`}>
              <span className="speaker">{m.role === "user" ? "あなた" : scenario.customer.name}</span>
              <div className="bubble">
                {m.content || <span className="typing">●●●</span>}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {error && <p className="error">{error}</p>}

        {evaluating ? (
          <div className="evaluating">
            <div className="spinner" />
            トレーナーが会話を評価しています…（30秒〜1分ほどかかります）
          </div>
        ) : hungUp ? (
          <div className="hangup">
            <p>
              <strong>{scenario.customer.name}が電話を切りました。</strong>
              <br />
              この通話を評価して、どこで流れが変わったかを確認しましょう。
            </p>
            <div className="composer-actions">
              <button className="btn accent" onClick={finish}>
                評価する
              </button>
              <button className="link" onClick={() => setHungUp(false)}>
                （切れていないので会話を続ける）
              </button>
              <button className="btn ghost" onClick={onQuit}>
                評価せずに戻る
              </button>
            </div>
          </div>
        ) : (
          <div className="composer">
            {hint && (
              <div className="hint-box">
                <div className="hint-head">
                  <strong>コーチのヒント</strong>
                  <button className="link" onClick={() => setHint(null)}>
                    閉じる
                  </button>
                </div>
                <p>{hint}</p>
              </div>
            )}
            <div className="composer-tools">
              <button className="btn ghost small" onClick={askHint} disabled={streaming || hintLoading}>
                {hintLoading ? "考え中…" : "💡 ヒント"}
              </button>
              {voiceSupported && (
                <button className={`btn small ${listening ? "recording" : "ghost"}`} onClick={toggleMic} disabled={streaming}>
                  {listening ? "● 録音中（押して停止）" : "🎤 音声入力"}
                </button>
              )}
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={speakOn}
                  onChange={(e) => {
                    setSpeakOn(e.target.checked);
                    if (!e.target.checked) window.speechSynthesis?.cancel();
                  }}
                />
                顧客の声を読み上げる
              </label>
            </div>
            <textarea
              ref={inputRef}
              rows={3}
              value={input}
              placeholder="発言を入力（Ctrl / ⌘ + Enter で送信）"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                // 日本語入力の変換確定 Enter で誤送信しないよう、修飾キー付きのみ送信
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              disabled={streaming}
            />
            <div className="composer-actions">
              <button className="btn primary" onClick={send} disabled={streaming || !input.trim()}>
                送信
              </button>
              <button className="btn accent" onClick={finish} disabled={streaming || salesTurns === 0}>
                終了して評価
              </button>
              <button
                className="btn ghost"
                onClick={() => {
                  if (salesTurns === 0 || confirm("評価せずに中断しますか？")) onQuit();
                }}
                disabled={streaming}
              >
                中断
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
