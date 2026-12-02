import { Hono, type MiddlewareHandler } from "hono";
import type { ChangeNotifier } from "../../../shared/changes";
import { ApiError, onError } from "../../../shared/http";
import type { ImageBucket } from "../../../shared/image";
import type { Db } from "../../../shared/store/db";
import type { ApiBindings, AppEnv } from "./bindings";
import { registerMcp } from "./mcp";

export interface ApiOptions {
  // 断るときは、next を呼ばずにレスポンスを返す。
  auth: MiddlewareHandler<AppEnv>;
  // テストで差し替える。
  now?: () => string;
}

export function createApi({
  auth,
  now = () => new Date().toISOString(),
}: ApiOptions) {
  const app = new Hono<AppEnv>();
  app.onError(onError);
  app.notFound((c) =>
    onError(new ApiError(404, "route_not_found", "route not found"), c),
  );

  // Hono は登録した順に middleware と handler を実行するので、auth をルートより先に登録する。
  app.use(auth);

  registerMcp(app, now);
  return app;
}

const NO_IMAGES: ImageBucket = {
  create: () => Promise.reject(new Error("no image bucket")),
  has: () => Promise.resolve(false),
  get: () => Promise.resolve(null),
};

const NO_CHANGES: ChangeNotifier = { changed: () => Promise.resolve() };

// テストだけが呼ぶ関数。
export function handleApi(
  request: Request,
  db: Db,
  auth: MiddlewareHandler<AppEnv>,
  now: () => string = () => new Date().toISOString(),
  uiUrl?: string,
  images: ImageBucket = NO_IMAGES,
  upload: Pick<ApiBindings, "IMAGE_UPLOAD_URL" | "IMAGE_UPLOAD_KEY"> = {},
  changes: ChangeNotifier = NO_CHANGES,
): Promise<Response> {
  return Promise.resolve(
    createApi({ auth, now }).fetch(request, {
      DB: db,
      MEDIA: images,
      CHANGES: changes,
      UI_URL: uiUrl,
      ...upload,
    }),
  );
}
