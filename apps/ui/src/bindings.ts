import type { Context, Hono } from "hono";
import type { ChangeFeed } from "../../../shared/changes";
import type { FileOpenWay, OpenerOs } from "../../../shared/file-path";
import type { PathIds } from "../../../shared/http";
import type { ImageBucket } from "../../../shared/image";
import type { Db } from "../../../shared/store/db";

export interface Assets {
  indexHtml(): Promise<string>;
}

// open は、開いたときは、実際に使った開き方を返す。
// path がその OS の絶対パスでないときと、path にファイルもディレクトリも無いときは "missing" を返す。
// 開くコマンドを起動できなかったときは "failed" を返す。
export interface FileOpener {
  os: OpenerOs;
  open(
    path: string,
    how: FileOpenWay,
  ): Promise<FileOpenWay | "missing" | "failed">;
}

export interface UiBindings {
  DB: Db;
  ASSETS: Assets;
  MEDIA: ImageBucket;
  CHANGES: ChangeFeed;
  MAPS_EMBED_KEY?: string;
  // /images/relay/... のパスの署名に使う secret なので、リポジトリに commit するファイルには書かない。
  IMAGE_RELAY_KEY?: string;
  // 画面を開くブラウザと同じ PC で動く実行環境だけが true を渡す。
  ON_USER_COMPUTER?: true;
  // ON_USER_COMPUTER を渡す実行環境が、開くコマンドを知る OS で動くときだけ渡す。
  FILE_OPENER?: FileOpener;
}

export type AppEnv = { Bindings: UiBindings } & PathIds;
export type UiApp = Hono<AppEnv>;
export type UiContext = Context<AppEnv>;
