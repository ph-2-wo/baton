import { ApiError, failure, json, jsonBody } from "../../../shared/http";
import { fileOpeningRequestSchema } from "../../../shared/model/file-opening-schema";
import type { FileOpened } from "../../../shared/model/responses";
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
    const r = await linkedFilePath(
      c.env.DB,
      c.var.sessionId,
      path,
      c.env.ON_USER_COMPUTER === true,
    );
    if (!r.ok) {
      throw failure(r);
    }
    const opened = await opener.open(r.value, how);
    if (opened === "missing") {
      throw new ApiError(404, "file_not_found", "no file at path");
    }
    if (opened === "failed") {
      throw new ApiError(
        500,
        "file_open_failed",
        "the command to open the path could not start on this computer",
      );
    }
    return json(c, 200, { how: opened } satisfies FileOpened);
  });
}
