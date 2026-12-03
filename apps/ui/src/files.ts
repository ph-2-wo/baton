import { ApiError, failure, jsonBody } from "../../../shared/http";
import { fileOpeningRequestSchema } from "../../../shared/model/file-opening-schema";
import { linkedFilePath } from "../../../shared/store/file-paths";
import type { UiApp } from "./bindings";
import { FILE_OPENINGS } from "./paths";

export function registerFileOpenings(app: UiApp) {
  app.post(FILE_OPENINGS, ...jsonBody(fileOpeningRequestSchema), async (c) => {
    const opener = c.env.FILE_OPENER;
    if (opener === undefined) {
      throw new ApiError(404, "route_not_found", "route not found");
    }
    const { path, how } = c.req.valid("json");
    const r = await linkedFilePath(c.env.DB, c.var.sessionId, path);
    if (!r.ok) {
      throw failure(r);
    }
    if ((await opener.open(r.value, how)) === "missing") {
      throw new ApiError(404, "file_not_found", "no file at path");
    }
    return c.body(null, 204);
  });
}
