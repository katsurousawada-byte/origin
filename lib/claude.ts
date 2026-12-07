import Anthropic from "@anthropic-ai/sdk";

// サーバー側でのみ使う。ANTHROPIC_API_KEY（または ant auth login のプロファイル）を自動で読む。
export const anthropic = new Anthropic();

export const MODEL = "claude-opus-5-5";

/** 安全性フィルタで断られたとき、サーバー側で自動的に別モデルへフォールバックする */
export function fallbackOptions(): {
  betas: Anthropic.Beta.AnthropicBeta[];
  fallbacks: Anthropic.Beta.Messages.BetaFallbacksParam;
} {
  return { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };
}

export function describeApiError(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) {
    return "APIキーが無効です。.env.local の ANTHROPIC_API_KEY を確認してください。";
  }
  if (error instanceof Anthropic.RateLimitError) {
    return "リクエストが集中しています。少し待ってから再度お試しください。";
  }
  if (error instanceof Anthropic.BadRequestError) {
    return `リクエストエラー: ${error.message}`;
  }
  if (error instanceof Anthropic.APIError) {
    return `APIエラー (${error.status}): ${error.message}`;
  }
  if (error instanceof Error && /api key|apiKey|authentication/i.test(error.message)) {
    return "APIキーが設定されていません。.env.local に ANTHROPIC_API_KEY を設定してください。";
  }
  return "予期しないエラーが発生しました。";
}
