import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { invalid } from "../../../../shared/http";
import { EXAMPLE_KINDS } from "../../../../shared/model/actions";
import { TERM_LIMITS } from "../../../../shared/model/limits";
import { termWord } from "../../../../shared/model/term-schema";
import { NOT_OBJECT, strict } from "../../../../shared/model/validation";
import { pickExamples } from "../../../../shared/store/examples";
import { readAllItems, readItems } from "../items";
import { readTerms } from "../terms";
import { readPending } from "../turns";
import { mySession, parseRef, parsed, type ToolContext } from "./args";
import {
  formatAll,
  formatExamples,
  formatItems,
  formatPending,
  formatTermLookups,
} from "./format";
import { textResult } from "./results";
import { lookUpTerms } from "./term-match";

const sessionsField = z
  .array(
    z
      .string({ error: "sessions must be an array of full session ids" })
      .min(1, { error: "a session id must not be empty" }),
    { error: "sessions must be an array of full session ids" },
  )
  .min(1, { error: "sessions must have at least one session id" })
  .max(8, { error: "sessions must have at most 8 session ids" })
  .optional();

const listSchema = strict(
  {
    include_decided: z
      .boolean({ error: "include_decided must be a boolean" })
      .optional(),
    sessions: sessionsField,
  },
  NOT_OBJECT,
);

const getSchema = strict(
  {
    item: z.string({ error: "item must be a number such as N3" }),
    sessions: sessionsField,
  },
  NOT_OBJECT,
);

const TERMS_COUNT = `terms must be an array of 1 to ${TERM_LIMITS.perRegistration} words`;

const termListSchema = strict(
  {
    terms: z
      .array(termWord, { error: TERMS_COUNT })
      .min(1, { error: TERMS_COUNT })
      .max(TERM_LIMITS.perRegistration, { error: TERMS_COUNT }),
  },
  NOT_OBJECT,
);

const exampleListSchema = strict(
  {
    kind: z.enum(EXAMPLE_KINDS, {
      error: `kind must be one of ${EXAMPLE_KINDS.join(", ")}`,
    }),
  },
  NOT_OBJECT,
);

async function forEachSession(
  ctx: ToolContext,
  sessions: string[] | undefined,
  read: (sessionId: string) => Promise<string>,
): Promise<CallToolResult> {
  if (sessions === undefined) {
    return textResult(await read(mySession(ctx)));
  }
  const out: string[] = [];
  for (const id of sessions) {
    out.push(`# Session ${id}\n${await read(id)}`);
  }
  return textResult(out.join("\n"));
}

export function itemList(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const { include_decided, sessions } = parsed(listSchema, input);
  const { DB, UI_URL } = ctx.env;
  return forEachSession(ctx, sessions, async (sessionId) => {
    if (include_decided !== true) {
      return formatPending(await readPending(DB, sessionId, true, UI_URL));
    }
    const all = await readAllItems(DB, sessionId);
    const pending = await readPending(DB, sessionId, false, UI_URL);
    return formatAll(all, pending.deferrals);
  });
}

export function itemGet(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const { item, sessions } = parsed(getSchema, input);
  const ref = parseRef(item);
  if (ref.kind !== "item") {
    throw invalid({
      field: "item",
      message: `${item} is a deferral; item_list shows deferrals. item_get reads an action or a request (N3)`,
    });
  }
  return forEachSession(ctx, sessions, async (sessionId) =>
    formatItems(ref.seq, await readItems(ctx.env.DB, sessionId, ref.seq)),
  );
}

export async function termList(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const { terms: words } = parsed(termListSchema, input);
  const { terms, deleted_by_user } = await readTerms(
    ctx.env.DB,
    mySession(ctx),
  );
  return textResult(
    formatTermLookups(lookUpTerms(words, terms, deleted_by_user)),
  );
}

export async function exampleList(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const { kind } = parsed(exampleListSchema, input);
  return textResult(formatExamples(await pickExamples(ctx.env.DB, kind)));
}
