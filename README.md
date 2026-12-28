# baton

エージェントが人に出す承認依頼（ネクストアクション）と、人に頼む作業（依頼）と、後回しにしたもの（後回し）を記録する API と、人がそれを見て返事をする画面。

## 構成

- `apps/api`: エージェントが呼ぶ API。
  エージェントが使う MCP server と、hook 専用の MCP server がある。
  migration（`apps/api/migrations`）もここにある。
- `apps/ui`: 人が見る画面。
  `apps/ui/src` は、画面（index.html）を返し、画面から書き込むルートを持つ。
  画面そのものは `apps/ui/client`（React、Vite）。
- `apps/upload`: 画像の upload を受ける API。
- `shared/`: `apps/` の3つが共有するコード。
  受け渡す値の型とバリデーション（`shared/model/`）、データベースへの読み書き（`shared/store/`）、画面に見える文字の辞書（`shared/screen-text/`）など。
- `local/`: `shared/` が受け取る interface の、自分の PC で動かすときの実装（Node.js 組み込みの SQLite の `Db`、ファイルシステムの `ImageBucket`、画面のビルドの出力を読む `Assets`）と、`Host` ヘッダーと `Origin` ヘッダーを検証する middleware と、エントリーポイント（`local/main.ts`）。
- `test/`: テスト。

## 始め方

自分の PC で動かすには、Node.js が必要（バージョンは [package.json](package.json) の `engines`）。
動くことを確かめた OS は Linux だけ。

このリポジトリを clone して、その中で次を実行する。

```bash
npm install
npm run build:ui
npm start
```

`npm start` が、MCP server の URL（`mcp:` の行）と画面の URL（`ui:` の行）を出す。
受け付けるのは、自分の PC からの接続だけ。
port と、データを置くディレクトリは、環境変数で変えられる（名前と既定値は [local/settings.ts](local/settings.ts) と [local/main.ts](local/main.ts)）。

## チャットの発言の記録

hook の定義で `user_prompt_submit` に `prompt` を渡すと、チャットの発言が原文でデータベースに残る。
発言に貼った秘密の値も残る。
残したくなければ、`prompt` を渡さない。

## 防げること・防げないこと

エージェントは、MCP のツールでは、人の返事を記録できない。
同じ PC のブラウザで開いたほかの Web ページからは、書き込めない。
エージェントが shell で、データを置くディレクトリのファイルを直に書き換えることは、防げない。
エージェントが、人と同じ OS のユーザーで動くため。
防ぐには、エージェントを別の OS のユーザーか sandbox の中で動かす。

## ほかの文書

- 手を入れる開発者: [CONTRIBUTING.md](CONTRIBUTING.md)
