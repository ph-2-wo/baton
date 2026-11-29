import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { invalid } from "../../../../shared/http";
import { parseTermRequest } from "../../../../shared/model/parse";
import type { UserDeletedNotice } from "../../../../shared/model/requests";
import { termBodyRequestSchema } from "../../../../shared/model/term-schema";
import {
  NOT_OBJECT,
  seqNumber,
  strict,
  toParsed,
} from "../../../../shared/model/validation";
import { addTerm, editTerm, removeTerm, restoreTerm } from "../terms";
import { mySession, parsed, unwrap, type ToolContext } from "./args";
import { textResult } from "./results";

const METHODS = ["add", "edit", "delete", "restore"] as const;
type Method = (typeof METHODS)[number];

const schema = strict(
  {
    method: z.enum(METHODS, {
      error: `method must be one of ${METHODS.join(", ")}`,
    }),
    term: z.unknown().optional(),
    id: z.unknown().optional(),
    body: z.unknown().optional(),
  },
  NOT_OBJECT,
);
type TermArgs = z.infer<typeof schema>;

const FIELDS: Record<Method, readonly string[]> = {
  add: ["term", "body"],
  edit: ["id", "body"],
  delete: ["id"],
  restore: ["id"],
};

function rejectUnused(a: TermArgs) {
  for (const key of ["term", "id", "body"] as const) {
    if (a[key] !== undefined && !FIELDS[a.method].includes(key)) {
      throw invalid({
        field: key,
        message: `${key} is not accepted with method ${a.method}`,
      });
    }
  }
}

const idOf = (a: TermArgs) =>
  unwrap(
    toParsed(
      seqNumber("id must be a positive integer (see term_list)"),
      a.id,
      "id",
    ),
  );

const noticeLines = (notices: UserDeletedNotice[] | undefined) =>
  (notices ?? []).map(
    (n) =>
      `Note: the user deleted an explanation of "${n.term}" on the screen (id ${n.id}, deleted at ${n.deleted_at}). Your explanation is added; decide yourself how to handle it.`,
  );

async function writeTerm(ctx: ToolContext, a: TermArgs): Promise<string[]> {
  const db = ctx.env.DB;
  const sessionId = mySession(ctx);
  switch (a.method) {
    case "add": {
      const req = unwrap(parseTermRequest({ term: a.term, body: a.body }));
      const r = await addTerm(db, sessionId, req, ctx.now());
      return [
        `Added an explanation to "${r.term}" (id ${r.id}).`,
        ...noticeLines(r.user_deleted),
      ];
    }
    case "edit": {
      const body = unwrap(toParsed(termBodyRequestSchema, { body: a.body }));
      const r = await editTerm(db, sessionId, idOf(a), body, ctx.now());
      return [`Edited the explanation of "${r.term}" (id ${idOf(a)}).`];
    }
    case "delete": {
      const r = await removeTerm(db, sessionId, idOf(a), ctx.now());
      return [`Deleted the explanation of "${r.term}" (id ${idOf(a)}).`];
    }
    case "restore": {
      const r = await restoreTerm(db, sessionId, idOf(a));
      return [`Restored the explanation of "${r.term}" (id ${idOf(a)}).`];
    }
  }
}

export async function termWrite(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const a = parsed(schema, input);
  rejectUnused(a);
  return textResult(`${(await writeTerm(ctx, a)).join("\n")}\n`);
}
