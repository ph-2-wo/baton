import { z } from "zod";
import { findNotationInLine } from "../notation";
import { KEY_PATTERN, REASONS, charLength } from "./limits";
import type { TurnRequest } from "./requests";

export type Parsed<T> =
  { ok: true; value: T } | { ok: false; field?: string; message: string };

export const isText = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0;

export const isSeq = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 1;

const FIELD_ALIASES = new Map([
  ["replaces.seq", "replaces_seq"],
  ["replaces.reason", "reason"],
  ["replaces.note", "note"],
]);

// firstOf に渡すのは、zod が必ず 1 つ以上の要素を入れる配列（失敗の issues、unrecognized_keys の keys）だけにする。
export function firstOf<T>(list: readonly T[]): T {
  const [head] = list;
  if (head === undefined) {
    throw new Error("expected a non-empty list from zod");
  }
  return head;
}

function pathField(path: readonly PropertyKey[]): string | undefined {
  let s = "";
  for (const p of path) {
    if (typeof p === "number") {
      s += `[${p}]`;
    } else if (s === "") {
      s += String(p);
    } else {
      s += `.${String(p)}`;
    }
  }
  return s === "" ? undefined : s;
}

export function issueOf(
  error: { issues: readonly z.core.$ZodIssue[] },
  root?: string,
): { field?: string; message: string } {
  const issue = firstOf(error.issues);
  const at = pathField(issue.path) ?? root;
  if (issue.code === "unrecognized_keys") {
    const key = firstOf(issue.keys);
    return {
      field: at === undefined ? key : `${at}.${key}`,
      message: issue.message,
    };
  }
  const message = issue.message.replaceAll("{field}", at ?? "");
  return at === undefined
    ? { message }
    : { field: FIELD_ALIASES.get(at) ?? at, message };
}

export function toParsed<T>(
  schema: z.ZodType<T>,
  input: unknown,
  root?: string,
): Parsed<T> {
  const r = schema.safeParse(input);
  return r.success
    ? { ok: true, value: r.data }
    : { ok: false, ...issueOf(r.error, root) };
}

export const unknownField = (key: string) => `unknown field: ${key}`;

// zod の strictObject に shape を渡すだけだと、unrecognized_keys の issue が shape の key の issue より後に並ぶ。
// なので、知らない key だけを見る strictObject を先に置き、pipe で z.object(shape) に渡す。
export function strict<S extends z.ZodRawShape>(
  shape: S,
  notObject: string,
  unknown: (key: string) => string = unknownField,
) {
  const keys = Object.fromEntries(
    Object.keys(shape).map((k) => [k, z.unknown().optional()]),
  );
  return z
    .strictObject(keys, {
      error: (iss) =>
        iss.code === "unrecognized_keys"
          ? unknown(firstOf(iss.keys))
          : notObject,
    })
    .pipe(z.object(shape));
}

export const NOT_OBJECT = "body must be a JSON object";

export const text = (message: string) =>
  z.string({ error: message }).min(1, { error: message });
export function checkPlainLine(value: string, ctx: z.RefinementCtx) {
  const hit = findNotationInLine(value);
  if (hit !== undefined) {
    ctx.addIssue({
      code: "custom",
      message: String.raw`{field} has ${hit}, but {field} is shown as written; :tone[text]{tone} and :icon{name=…} work only in a text part's body, on_ok, on_ng and a term's body; move it there, or to show it as plain text there, escape the colon as \:`,
    });
  }
}

export const line = (message: string) =>
  text(message)
    .regex(/^[^\r\n]*$/u, { error: message })
    .superRefine(checkPlainLine);
export const shortLine = (max: number, message: string) =>
  line(message).refine((s) => charLength(s) <= max, { error: message });
export const seqNumber = (message: string) =>
  z.number({ error: message }).refine(isSeq, { error: message });
export const keyString = (message: string) =>
  z.string({ error: message }).regex(KEY_PATTERN, { error: message });
export const reason = (message: string) => z.enum(REASONS, { error: message });

export function firstDuplicate<T>(
  list: readonly T[],
  keyOf: (v: T) => unknown,
): { index: number; item: T } | undefined {
  const index = list.findIndex((v, i) =>
    list.slice(0, i).some((o) => keyOf(o) === keyOf(v)),
  );
  const item = list[index];
  return item === undefined ? undefined : { index, item };
}

const TS_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;

// Date.parse は 2026-02-30 のような無い日付を翌月へ繰り上げて受けるので、書き戻して一致するかで確かめる。
const isTs = (v: string): boolean => {
  if (!TS_PATTERN.test(v)) {
    return false;
  }
  const ms = Date.parse(v);
  return !Number.isNaN(ms) && new Date(ms).toISOString() === v;
};

const TS_MESSAGE =
  "ts must be UTC ISO 8601 with milliseconds (YYYY-MM-DDTHH:MM:SS.sssZ)";

export const turnRequestSchema: z.ZodType<TurnRequest> = strict(
  {
    workspace: text("workspace must be a non-empty string"),
    agent: text("agent must be a non-empty string").optional(),
    place: text("place must be a non-empty string").optional(),
    ts: z
      .string({ error: TS_MESSAGE })
      .refine(isTs, { error: TS_MESSAGE })
      .optional(),
  },
  NOT_OBJECT,
);
