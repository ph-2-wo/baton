import {
  commentEditRequestSchema,
  commentRequestSchema,
} from "../../../shared/model/decision-schema";
import { failure, json, jsonBody } from "../../../shared/http";
import {
  addComment,
  deleteComment,
  editComment,
} from "../../../shared/store/comments";
import type { UiApp } from "./bindings";
import { ACTION_COMMENTS, COMMENT, REQUEST_COMMENTS } from "./paths";

export function registerCardComments(app: UiApp, now: () => string) {
  app.post(ACTION_COMMENTS, ...jsonBody(commentRequestSchema), async (c) => {
    const r = await addComment(
      c.env.DB,
      c.var.sessionId,
      "action",
      c.var.id,
      c.req.valid("json"),
      now(),
    );
    if (!r.ok) {
      throw failure(r);
    }
    return json(c, 201, r.value);
  });

  app.post(REQUEST_COMMENTS, ...jsonBody(commentRequestSchema), async (c) => {
    const r = await addComment(
      c.env.DB,
      c.var.sessionId,
      "request",
      c.var.id,
      c.req.valid("json"),
      now(),
    );
    if (!r.ok) {
      throw failure(r);
    }
    return json(c, 201, r.value);
  });
}

export function registerCommentEdits(app: UiApp, now: () => string) {
  app.patch(COMMENT, ...jsonBody(commentEditRequestSchema), async (c) => {
    const r = await editComment(
      c.env.DB,
      c.var.sessionId,
      c.var.id,
      c.req.valid("json").text,
      now(),
    );
    if (!r.ok) {
      throw failure(r);
    }
    return json(c, 200, r.value);
  });

  app.delete(COMMENT, async (c) => {
    const r = await deleteComment(c.env.DB, c.var.sessionId, c.var.id, now());
    if (!r.ok) {
      throw failure(r);
    }
    return json(c, 200, r.value);
  });
}
