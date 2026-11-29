import type { Hono } from "hono";
import type { ImageBucket } from "../../../shared/image";
import type { Db } from "../../../shared/store/db";

export interface ApiBindings {
  DB: Db;
  MEDIA: ImageBucket;
  UI_URL?: string;
  IMAGE_UPLOAD_URL?: string;
  IMAGE_UPLOAD_KEY?: string;
}

export interface AppEnv {
  Bindings: ApiBindings;
}
export type ApiApp = Hono<AppEnv>;
