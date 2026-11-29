import { commentTemplateRequestSchema } from "../../../shared/model/decision-schema";
import { failure, json, jsonBody } from "../../../shared/http";
import {
  addCommentTemplate,
  deleteCommentTemplate,
  editCommentTemplate,
} from "../../../shared/store/comment-templates";
import type { UiApp } from "./bindings";
import { COMMENT_TEMPLATE, COMMENT_TEMPLATES } from "./paths";

export function registerCommentTemplates(app: UiApp, now: () => string) {
  registerAdd(app, now);
  registerEdits(app, now);
}

function registerAdd(app: UiApp, now: () => string) {
  app.post(
    COMMENT_TEMPLATES,
    ...jsonBody(commentTemplateRequestSchema),
    async (c) => {
      const r = await addCommentTemplate(
        c.env.DB,
        c.var.sessionId,
        c.req.valid("json"),
        now(),
      );
      if (!r.ok) {
        throw failure(r);
      }
      return json(c, 201, r.value);
    },
  );
}

function registerEdits(app: UiApp, now: () => string) {
  app.patch(
    COMMENT_TEMPLATE,
    ...jsonBody(commentTemplateRequestSchema),
    async (c) => {
      const r = await editCommentTemplate(
        c.env.DB,
        c.var.sessionId,
        c.var.id,
        c.req.valid("json"),
        now(),
      );
      if (!r.ok) {
        throw failure(r);
      }
      return json(c, 200, r.value);
    },
  );

  app.delete(COMMENT_TEMPLATE, async (c) => {
    const r = await deleteCommentTemplate(
      c.env.DB,
      c.var.sessionId,
      c.var.id,
      now(),
    );
    if (!r.ok) {
      throw failure(r);
    }
    return json(c, 200, r.value);
  });
}
