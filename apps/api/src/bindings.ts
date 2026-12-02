import type { Hono } from "hono";
import type { ChangeNotifier } from "../../../shared/changes";
import type { ImageBucket } from "../../../shared/image";
import type { Db } from "../../../shared/store/db";

export interface ApiBindings {
  DB: Db;
  MEDIA: ImageBucket;
  CHANGES: ChangeNotifier;
  UI_URL?: string;
  IMAGE_UPLOAD_URL?: string;
  IMAGE_UPLOAD_KEY?: string;
}

export interface AppEnv {
  Bindings: ApiBindings;
}
export type ApiApp = Hono<AppEnv>;
