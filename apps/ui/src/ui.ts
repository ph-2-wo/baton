// 書き込みのルートを apps/api でなく apps/ui/src に置くのは、ブラウザが通れるのが createUi に渡した auth の middleware だから。
// apps/api に置くと、apps/api の auth の middleware を通れるエージェントが、actor = user の行を書けてしまう。
// データベースへの読み書きは shared/store/ の関数だけで行い、apps/ui/src/ に SQL を書かない。
import { Hono, type MiddlewareHandler } from "hono";
import { onError } from "../../../shared/http";
import type { AppEnv, UiBindings } from "./bindings";
import { notifyWrites, registerChanges } from "./changes";
import { registerCommentTemplates } from "./comment-templates";
import { registerCardComments, registerCommentEdits } from "./comments";
import { registerData } from "./data";
import { registerChoice, registerDone } from "./decisions";
import { registerExamples } from "./examples";
import { registerFileOpenings } from "./files";
import { securityHeaders } from "./headers";
import { registerImageRelay, registerImages } from "./images";
import { renderMessage } from "./message";
import { text } from "./text";
import { html, registerPages } from "./page";
import { checkPaths } from "./paths";
import type { Outbound } from "./relay-fetch";
import { registerTermBodies } from "./terms";

export interface UiOptions {
  // 断るときは、next を呼ばずにレスポンスを返す。
  auth: MiddlewareHandler<AppEnv>;
  // テストで差し替える。
  now?: () => string;
  // テストで差し替える。
  outbound?: Outbound | undefined;
}

export function createUi({
  auth,
  now = () => new Date().toISOString(),
  outbound = (url, init) => fetch(url, init),
}: UiOptions) {
  const app = new Hono<AppEnv>();
  app.onError(onError);
  app.notFound((c) => html(c, 404, renderMessage(text("notice.pageNotFound"))));

  // auth の middleware が断ったレスポンスにもヘッダーを付けるので、securityHeaders を最初に登録する。
  app.use(securityHeaders);

  // headers.ts の IMAGE_CACHE の private は、auth がこれより下のどのルートよりも先に登録されていることを前提にする。
  app.use(auth);
  app.use(notifyWrites);

  registerPages(app);
  registerImages(app);
  registerImageRelay(app, outbound);
  checkPaths(app);
  registerData(app);
  registerChanges(app);
  registerChoice(app, now);
  registerCardComments(app, now);
  registerCommentEdits(app, now);
  registerCommentTemplates(app, now);
  registerTermBodies(app, now);
  registerExamples(app, now);
  registerDone(app, now);
  registerFileOpenings(app);
  return app;
}

// テストだけが呼ぶ関数。
export function handleRequest(
  request: Request,
  env: UiBindings,
  auth: MiddlewareHandler<AppEnv>,
  now: () => string = () => new Date().toISOString(),
  outbound?: Outbound,
): Promise<Response> {
  return Promise.resolve(createUi({ auth, now, outbound }).fetch(request, env));
}
