# 開発

このリポジトリに手を入れる人向けの文書。

## コマンド

```bash
npm install
npm run check
```

`npm run check` は、次を順に実行し、落ちたところで止まる。

```bash
npm run check:names
npm run typecheck
npm run lint
npm run format:check
npm run knip
npm test
```

`check:names` は、同じディレクトリに、拡張子と大文字小文字を除くと同じ名前になるファイルの組（`Map.tsx` と `map.ts` など）が無いことを確かめる。
Vite は、拡張子なしの import を `.ts`、`.tsx` の順に試す。
大文字小文字を区別しないファイルシステム（macOS の既定など）では、`./Map` が `map.ts` に当たり、`npm run build:ui` が落ちる。
`.tsx` の部品は PascalCase、それ以外の `.ts` は camelCase の、中身の分かる別の名前にする。

直している間は、lint と test を、変えた所に絞って実行してよい。
lint は、変えたファイルをまとめて1回で渡す（`npx eslint <ファイル> <ファイル> ...`）。
test は、変えたファイルのテストのファイルをまとめて1回で渡す（`npx vitest run <ファイル> <ファイル> ...`）。
テストの helper・Fake・画面のコンポーネントのように、多くのテストが使うものを変えたときは、`npm test` で全部実行する。
push の前には、`npm run check` を実行する。

整形は Prettier で、既定の設定を使う。
`npm run format` で書き換える。
対象は、`.prettierignore` に書いたものを除く全部。
除く理由は `.prettierignore` のコメントに書く。

画面は `npm run build:ui` で `apps/ui/dist/` にビルドする。

## スキーマを変えるとき

スキーマの正本は `shared/store/schema.ts`（Drizzle）にある。
値の一覧の CHECK は、`shared/model/` の配列（`LEVELS`・`REASONS`・`REQUEST_TYPES`）から作る。
表を足すときも変えるときも、先に `schema.ts` を変え、`npx drizzle-kit generate --name <名前>` で `apps/api/migrations/` に migration を作る（設定は `drizzle.config.ts`）。
適用済みのファイルは変えない。
`apps/api/migrations/meta/` は drizzle-kit のスナップショットで、次の差分の起点になる。
`schema.ts` と、migration を全部適用した形が同じかは、`test/schema-source.test.ts` が確かめる。
CHECK を変えるときは表を作り直す。
列を足す・消すだけなら、drizzle-kit が CHECK のために表の作り直しを出しても、`ALTER TABLE … ADD`（列の CHECK を付ける）・`ALTER TABLE … DROP COLUMN` の手書きに置き換える。
作り直すと、その表を指す子の表まで作り直すことになるため。
`ADD` は、NOT NULL の列に NULL でない既定値があれば足せ、列の CHECK も付けられる（[ALTER TABLE ADD COLUMN](https://www.sqlite.org/lang_altertable.html#altertabaddcol)）。
`DROP COLUMN` は、列が index・ほかの列の CHECK・外部キー制約に使われていなければ消せる（[ALTER TABLE DROP COLUMN](https://www.sqlite.org/lang_altertable.html#altertabdropcol)）。
Drizzle で書けない trigger は `shared/store/schema-triggers.ts` が正本で、drizzle-kit は出さないので、migration に同じ文を手で書く。
`items` を作り直すときは、表と一緒に消える trigger を張り直す。

migration は、外部キー制約を有効にしたまま適用しても失敗しない形で書く。
`local/apply-migrations.ts` は migration をトランザクションの中で適用し、トランザクションの中では `PRAGMA foreign_keys` を変えられないため（[Foreign Key Support](https://www.sqlite.org/foreignkeys.html#fk_enable)）。
drizzle-kit が出す表の作り直しは `PRAGMA foreign_keys=OFF` を前提にしているので、生成した SQL を次の手順の手書きに置き換える（スナップショットは生成したまま残す）。
その表を読むビューを先に消し、最後に張り直す。
ほかの表の外部キー制約に指されている表を作り直すときは、指す側の表も新しい表を指すように作り直し、古い表は指す側から順に消す。
子の行に指されている親の表を消すと、`PRAGMA defer_foreign_keys = on` で外部キー制約の検査を遅らせても、トランザクションの終わりの検査で失敗する（[CREATE, ALTER and DROP TABLE commands](https://www.sqlite.org/foreignkeys.html#fk_schemacommands)）。
なので、新しい表を先に作って行を写し、古い表は子から順に消してから、新しい表に名前を付け直す。
アクションと依頼の未処理を変える書き込みを足すときは、`shared/store/history.ts` の `rebuildPendingKeys` のコメントの規則に従う。
画面が読むデータ（セッションの中身・セッションの一覧・用語集・コメントの定型文）を変える書き込みを足すときは、同じ batch に `shared/store/versions.ts` の `bumpVersions` を足す。
足し忘れは、`test/helpers.ts` の `setup()` が落とす。

## テスト

テストは Vitest の2つの project（`vitest.config.ts`）に分かれ、`npm test` が両方を実行する。
手元で初めて実行するときは、先に `npx playwright install chromium` で Chromium を入れる。

- `node`（`test/*.test.ts`）: 単体テスト。
  Node.js 組み込みの SQLite に `apps/api/migrations/` を適用した表で、`Db` の Node.js 組み込みの SQLite の実装（`local/sqlite-db.ts`）を通して、データベースへの読み書きまで確かめる。
  `ImageBucket` は、保存したものを読み戻せる fake（`test/helpers.ts` の `fakeBucket`）で確かめる。
  seed と読み戻しは、`test/agent.ts` の `agent`（`setup()` が返す）で、`apps/api/src/` の関数（`actions.ts` の関数など）を直に呼ぶ。
  MCP のツールの振る舞いは、`test/mcp-client.ts` と `test/hook-client.ts` が `POST /mcp`・`POST /hooks/mcp` を呼んで確かめる。
  外部の画像を返すパス（`test/ui-relay.test.ts`）は、origin server への fetch を、URL ごとのレスポンスを返す Stub に差し替え、署名と検証は差し替えない。
- `browser`（`test/browser/`）: Vitest の Browser Mode（Playwright の Chromium）で、画面のコンポーネントをブラウザに描いて確かめる。
  - コンポーネントテスト（`<コンポーネントの名前>.test.tsx`）は、コンポーネント1つを `vitest-browser-react` で描き、操作して確かめる。
  - 統合テストは、画面全体（`apps/ui/client/src/Screen.tsx`）を描いて確かめる。
    画面を開く helper は `test/browser/screen-helpers.tsx` にある。
  - `parts.test.tsx` は、カードの部品を文字数の上限（`shared/model/limits.ts` の `*_LIMITS`）いっぱいの中身でスマホの幅に描き、文字の横のはみ出しと、絶対配置の文字どうしの重なりを測る。
  - `pc-layout.test.tsx` は、`page.viewport` で窓の大きさを変え、840px 以上の画面の骨組み・Grid と横送りの分かれ・送りと移動・840px をまたぐときの URL を確かめる。
    段の形を決める関数の境の値は、`test/deck-shape.test.ts` が確かめる。
    `pc-comment-pane.test.tsx` は、コメントの欄を開いたときのサイドバーの出し方と、行が変わったときの欄の宛先と下書きを確かめる。
    `pc-keys-touch.test.tsx` は、840px 以上のタッチの縦の送りと、キー操作を確かめる。
    `pc-deck-input.test.tsx` は、マウスのドラッグが範囲選択になることと、トラックパッドの大きな横スワイプで複数枚送ることを確かめる。
    この4つのファイルの共通の定数と locator は `test/browser/pc-helpers.tsx` にある。
  - `*.coarse.test.tsx` は、`hasTouch` を有効にした context（`(pointer: coarse)` に当たる）で実行する project（`browser-coarse`）に分かれ、`browser` の project からは除く。

`Db` と `ImageBucket` の実装は、契約のテストで確かめる。

- `Db`: `test/db-contract.ts` の `describeDbContract`。
  `test/db-contract-sqlite.test.ts` が `local/sqlite-db.ts` に実行する。
- `ImageBucket`: `test/image-bucket-contract.ts` の `describeImageBucketContract`。
  `test/image-bucket-contract-files.test.ts` が、`fakeBucket` と、ファイルシステムの実装（`local/fs-image-bucket.ts`）に実行する。
- `ChangeFeed`: `test/change-feed-contract.ts` の `describeChangeFeedContract`。
  `test/change-feed-node.test.ts` が、Node.js の実装（`local/node-changes.ts`）を、画面のアプリ（`createUi`）を通して実行する。
