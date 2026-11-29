import type { z } from "zod";
import { invalid } from "../../../../shared/http";
import { toParsed, type Parsed } from "../../../../shared/model/validation";
import type { ApiBindings } from "../bindings";

// ヘッダーの名前はアンダースコアを使わず、ハイフンでつなぐ。
// nginx は、既定（underscores_in_headers off）でアンダースコアを含む名前のヘッダーを無視するため。
export const SESSION_HEADER = "x-next-action-session-id";

export interface ToolContext {
  env: ApiBindings;
  sessionId: string | undefined;
  now: () => string;
}

export function mySession(ctx: ToolContext): string {
  if (ctx.sessionId === undefined) {
    throw invalid({
      field: SESSION_HEADER,
      message: `the request has no ${SESSION_HEADER} header, so the session is unknown; the MCP client must send the id of the calling session in this header`,
    });
  }
  return ctx.sessionId;
}

export function parsed<T>(schema: z.ZodType<T>, input: unknown): T {
  return unwrap(toParsed(schema, input ?? {}));
}

export function unwrap<T>(p: Parsed<T>): T {
  if (!p.ok) {
    throw invalid({
      message: p.message,
      ...(p.field === undefined ? {} : { field: p.field }),
    });
  }
  return p.value;
}

export interface Ref {
  kind: "item" | "deferral";
  seq: number;
}

export function parseRef(raw: string, field = "item"): Ref {
  const s = raw.normalize("NFKC");
  const m = /^([ND]?)([1-9]\d*)$/iu.exec(s);
  if (m?.[2] !== undefined) {
    return {
      kind: m[1]?.toUpperCase() === "D" ? "deferral" : "item",
      seq: Number(m[2]),
    };
  }
  const old = /^[AR]([1-9]\d*)$/iu.exec(s);
  throw invalid({
    field,
    message:
      old?.[1] === undefined
        ? `${raw} is not a number; write N3 for an action or a request, D2 for a deferral`
        : `${raw} cannot be used; actions and requests are numbered with N (N${old[1]})`,
  });
}
