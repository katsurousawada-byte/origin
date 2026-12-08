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

<!-- BEGIN PERSONAL_DEV_PM_RULES -->
## 個人開発 PM の共通ルール
- ユーザーから開発全体の運営を任された主会話を PM とする。PM から作業を割り当てられた担当は実行担当であり、独自に全体管理を始めない。
- PM は、開始・再開・コンテキスト整理後に、プロジェクトルートを基準とする docs/PM_RUNBOOK.md と、その運用情報・状態メモを実際に読み、現状と照合する。設定済みの導入作業を繰り返さない。
- 実行担当は、渡された目的、担当範囲、作業場所、起点 commit、完了条件、検証方法に従い、成果と問題を PM へ返す。
- 全体方針の変更、基準ブランチへの統合、マージ順序は PM が管理する。担当は明示的な委任なしに独自のマージを行わない。
- 同時実装数に固定上限を設けない。独立した仕事を必要な数だけ並列化し、同じ worktree・ブランチの同時書き込みは一担当にする。
- 既存の未保存作業と他担当の成果を保全し、検証対象と実際の変更を一致させる。実施していない検証や未完了の統合を、完了と報告しない。
<!-- END PERSONAL_DEV_PM_RULES -->
