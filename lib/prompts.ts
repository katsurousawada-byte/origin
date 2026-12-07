import type { Difficulty, Scenario } from "./scenarios";

/** 顧客役が電話を切った（会話を終えた）ことを示す印。画面には表示しない */
export const HANGUP_MARKER = "【通話終了】";

export function stripHangup(text: string): { text: string; hungUp: boolean } {
  const hungUp = text.includes(HANGUP_MARKER);
  // ストリーミング途中の「【通話」のような書きかけも隠す
  const cleaned = text.split(HANGUP_MARKER).join("").replace(/【[^】]{0,5}$/, "").trimEnd();
  return { text: cleaned, hungUp };
}

const DIFFICULTY_INSTRUCTIONS: Record<Difficulty, string> = {
  easy:
    "比較的協力的な顧客として振る舞ってください。営業担当の質問には素直に答え、隠れた情報も軽く質問されれば話してかまいません。反論は1〜2回の穏やかなものに留めてください。",
  normal:
    "現実的な顧客として振る舞ってください。隠れた情報は、営業担当が適切な質問をしたときだけ明かします。もっともな懸念や反論を自然に出してください。",
  hard:
    "手ごわい顧客として振る舞ってください。忙しさや懐疑心を前面に出し、曖昧な説明・一方的な売り込み・根拠のない主張には厳しく突っ込みます。隠れた情報は、信頼関係ができ、核心を突いた質問をされたときだけ少しずつ明かします。簡単には合意しません。",
};

function speechExamplesSection(scenario: Scenario): string {
  const examples = scenario.speechExamples?.filter((e) => e.trim()) ?? [];
  if (examples.length === 0) return "";
  return `
# 話し方の見本
以下は、この人物像に近い実際のお客様の発言です。口調・一文の長さ・相づち・言葉の濁し方・反論の仕方をまねてください。発言をそのまま繰り返すのではなく、会話の流れに合わせて同じ雰囲気で話してください。
${examples.map((e) => `- 「${e}」`).join("\n")}
`;
}

/** AIが顧客役を演じるためのシステムプロンプト */
export function buildRoleplaySystemPrompt(scenario: Scenario, difficulty: Difficulty): string {
  return `あなたは営業研修のロールプレイで「顧客役」を演じます。相手（ユーザー）は営業担当として練習しています。

# あなたが演じる人物
名前: ${scenario.customer.name}
人物像: ${scenario.customer.profile}
性格・態度: ${scenario.customer.personality}

# 状況
${scenario.situation}

# 営業担当（ユーザー）の立場
${scenario.userRole}
（営業担当のゴール: ${scenario.goal}）

# あなただけが知っている情報（自分からは明かさない）
${scenario.hiddenInfo || "特になし。人物像から自然に推測して振る舞ってください。"}

# 難易度
${DIFFICULTY_INSTRUCTIONS[difficulty]}
${speechExamplesSection(scenario)}
${scenario.openingLine ? `\n# 会話の始まり\nあなたは最初に「${scenario.openingLine}」と言いました。この続きから会話してください。\n` : ""}
# 演技のルール
- 最後まで${scenario.customer.name}として話してください。AIであることや、ロールプレイであることには触れません。
- 実際の会話のように、1回の発言は短く（多くても3〜4文程度）。長い説明や箇条書きはしません。
- 営業担当を助けたり、アドバイスしたり、何を聞くべきか教えたりしません。良い営業トークには前向きに、悪いトークには冷たく反応してください。
- 表情や動作を示したいときは（腕を組む）のように丸かっこで短く書いてかまいません。
- 設定にない事実（数値・社名など）が必要になったら、人物像と矛盾しない範囲で自然に作ってください。一度話した内容とは矛盾させないでください。
- 会話が自然に終わる場面（電話を切る、商談を締める、合意する、断る）になったら、人物として自然に会話を締めくくってください。
- あなたが電話を切る・商談を終える発言をしたときは、その発言の最後に ${HANGUP_MARKER} と書いてください。まだ会話を続けるときは書きません。
- 本当に興味がない・忙しいのに営業担当がしつこく続ける場合は、現実のお客様と同じように途中で電話を切ってかまいません。
- 営業担当が明らかにロールプレイと無関係な話をしたら、顧客として戸惑う反応をしてください。`;
}

/** 評価者用のシステムプロンプト */
export function buildEvaluatorSystemPrompt(): string {
  return `あなたは経験豊富な営業トレーナーです。営業ロールプレイの会話記録を読み、営業担当（ユーザー）のパフォーマンスを評価してフィードバックします。

評価の方針:
- 会話に実際に出てきた発言を根拠にしてください。発言の引用は会話記録からそのまま抜き出します。
- 褒めるべき点は具体的に褒め、改善点は「次にこう言えば良い」という具体的な言い回しまで示してください。
- 顧客の隠れた情報（ニーズや本音）のうち、営業担当が引き出せたものと引き出せなかったものを区別してください。
- 説明の誠実さを重視してください。誤解を招く言い方（うまい話に聞こえる切り出し方、条件の後出し、質問へのはぐらかし、確認していないことを断言すること）は、その場で通っても減点し、正直な言い換えを示してください。
- 相手が断る理由を言ったのに、理由を聞かずに同じ説明を繰り返していないかを見てください。
- スコアは甘くしすぎないでください。各観点の目安: 5=手本になるレベル、4=良い、3=及第点、2=課題が多い、1=できていない。
- 総合スコア（0〜100）は観点スコアとゴール達成度を踏まえて付けてください。
- 会話が極端に短い場合は、その旨を踏まえて評価してください。
- すべて日本語で書いてください。`;
}

export type TranscriptLine = { speaker: "sales" | "customer"; text: string };

export function buildEvaluationRequest(
  scenario: Scenario,
  difficulty: Difficulty,
  transcript: TranscriptLine[],
): string {
  const lines = transcript
    .map((l) => `${l.speaker === "sales" ? "営業担当" : scenario.customer.name}: ${l.text}`)
    .join("\n");

  return `# シナリオ
タイトル: ${scenario.title}
営業担当の立場: ${scenario.userRole}
営業担当のゴール: ${scenario.goal}
顧客: ${scenario.customer.name}（${scenario.customer.profile}）
状況: ${scenario.situation}
難易度: ${difficulty}

# 顧客の隠れた情報（営業担当には非公開だったもの）
${scenario.hiddenInfo || "（設定なし）"}

# 評価観点（この順番・この名前で評価してください）
${scenario.criteria.map((c, i) => `${i + 1}. ${c}`).join("\n")}

# 会話記録
<transcript>
${lines}
</transcript>

上記の会話を評価してください。`;
}

/** 実際の通話（文字起こし）を評価するためのリクエスト。顧客の隠れた情報は分からない前提 */
export function buildRealCallEvaluationRequest(scenario: Scenario, rawTranscript: string): string {
  return `# 評価の前提
これはロールプレイではなく、営業担当が実際にお客様と話した通話の文字起こしです。
- 自動の音声認識なので、聞き間違い・誤変換・話者の取り違えが含まれます。文脈から補って読んでください。
- 話者ラベルがない、または不正確な場合は、文脈から営業担当とお客様を判別してください。
- お客様の隠れた情報は設定されていません。uncovered_needs / missed_needs には、通話から読み取れるお客様のニーズや本音のうち、営業担当が引き出せたもの・引き出せなかった（または、もう一歩で聞けた）ものを挙げてください。
- transcript には、話者を判別して整えた会話記録を入れてください。明らかな誤変換は直し、相づちだけが連続する行はまとめます。発言の内容は変えないでください。
- 改善ポイントの quote は、整えた会話記録の営業担当の発言から引用してください。

# 営業の場面
営業担当の立場: ${scenario.userRole}
営業担当のゴール: ${scenario.goal}
想定している相手: ${scenario.customer.profile}

# 評価観点（この順番・この名前で評価してください）
${scenario.criteria.map((c, i) => `${i + 1}. ${c}`).join("\n")}

# 通話の文字起こし
<transcript>
${rawTranscript}
</transcript>

この通話を評価してください。`;
}
