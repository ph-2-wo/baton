import {
  choiceRequestSchema,
  doneRequestSchema,
} from "../../../shared/model/decision-schema";
import { failure, json, jsonBody } from "../../../shared/http";
import {
  chooseOnScreen,
  markRequestDone,
} from "../../../shared/store/screen-decisions";
import type { UiApp } from "./bindings";
import { CHOICE, DONE } from "./paths";

export function registerChoice(app: UiApp, now: () => string) {
  app.put(CHOICE, ...jsonBody(choiceRequestSchema), async (c) => {
    const r = await chooseOnScreen(
      c.env.DB,
      c.var.sessionId,
      c.var.id,
      c.req.valid("json").key,
      now(),
    );
    if (!r.ok) {
      throw failure(r);
    }
    return json(c, 200, { current: r.value });
  });
}

export function registerDone(app: UiApp, now: () => string) {
  app.put(DONE, ...jsonBody(doneRequestSchema), async (c) => {
    const { done, choice_key } = c.req.valid("json");
    const r = await markRequestDone(
      c.env.DB,
      c.var.sessionId,
      c.var.id,
      done,
      now(),
      choice_key,
    );
    if (!r.ok) {
      throw failure(r);
    }
    return json(c, 200, { current: r.value });
  });
}
