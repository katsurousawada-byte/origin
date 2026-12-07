# 営業ロープレAI

Next.js（App Router）＋ Claude API の営業ロールプレイ練習アプリ。説明は README.md、通話分析は docs/call-analysis.md。

## 確認のしかた
- `npm test`: にせ Claude API を使った結合テスト（APIキー不要）。変更したら必ず通す。
- `npm run verify:live`: 本物の Claude API で全機能を一通り動かす（ANTHROPIC_API_KEY が必要、少額の料金がかかる）。
  スクリプト側で ANTHROPIC_BASE_URL を外して本物の API に向けている。

## 注意
- 通話の録音・文字起こしの原文（実在の店名・人名を含む）はリポジトリに入れない。
- 顧客役・評価のプロンプトは lib/prompts.ts、シナリオは lib/scenarios.ts と lib/presets-telesales.ts。
- claude.ai 版（claude-ai/）: シナリオを変えたら `npm run export:claude-ai` でシナリオ集.md を作り直す。プロンプトを変えたら claude-ai/プロジェクトの指示.md も合わせて直す。
