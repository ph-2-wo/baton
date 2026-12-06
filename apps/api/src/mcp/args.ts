import { z } from "zod";
import { invalid } from "../../../../shared/http";
import { toParsed, type Parsed } from "../../../../shared/model/validation";
import type { ApiBindings } from "../bindings";

// ヘッダーの名前はアンダースコアを使わず、ハイフンでつなぐ。
// nginx は、既定（underscores_in_headers off）でアンダースコアを含む名前のヘッダーを無視するため。
export const SESSION_HEADER = "x-baton-session-id";

// 旧名のヘッダーを送る設定が残っているため、一時的に受け付ける。
// 後の PR で、この定数と mcp.ts の参照を消す。
export const LEGACY_SESSION_HEADER = "x-next-action-session-id";

export interface ToolContext {
  env: ApiBindings;
  sessionId: string | undefined;
  now: () => string;
}

const META_SESSION_SOURCES: readonly z.ZodType<string>[] = [
  // Codex CLI
  z
    .object({ "x-codex-turn-metadata": z.object({ session_id: z.string() }) })
    .transform((m) => m["x-codex-turn-metadata"].session_id),
];

export function sessionFromMeta(meta: unknown): string | undefined {
  for (const source of META_SESSION_SOURCES) {
    const r = source.safeParse(meta);
    if (r.success && r.data.trim() !== "") {
      return r.data.trim();
    }
  }
  return undefined;
}

export function mySession(ctx: ToolContext, inputSession?: string): string {
  const id = inputSession ?? ctx.sessionId;
  if (id === undefined) {
    throw invalid({
      field: SESSION_HEADER,
      message: `the session is unknown; the MCP client must send the id of the calling session in the ${SESSION_HEADER} header, or in params._meta of tools/call where the client sets it (Codex CLI: x-codex-turn-metadata.session_id)`,
    });
  }
  return id;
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
