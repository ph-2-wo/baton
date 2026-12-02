import type { Context, Hono } from "hono";
import type { ChangeFeed } from "../../../shared/changes";
import type { PathIds } from "../../../shared/http";
import type { ImageBucket } from "../../../shared/image";
import type { Db } from "../../../shared/store/db";

export interface Assets {
  indexHtml(): Promise<string>;
}

export interface UiBindings {
  DB: Db;
  ASSETS: Assets;
  MEDIA: ImageBucket;
  CHANGES: ChangeFeed;
  MAPS_EMBED_KEY?: string;
  // /images/relay/... のパスの署名に使う secret なので、リポジトリに commit するファイルには書かない。
  IMAGE_RELAY_KEY?: string;
}

export type AppEnv = { Bindings: UiBindings } & PathIds;
export type UiApp = Hono<AppEnv>;
export type UiContext = Context<AppEnv>;
