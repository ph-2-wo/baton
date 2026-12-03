// apps/ui/client のバンドルからも読むので、zod を読まないファイルに置く。
// apps/ui/client/src/notation.ts と findBadNotation は、同じ judgeDirective で判定する。
import type { TextDirective } from "mdast-util-directive";
import { toString } from "mdast-util-to-string";
import { findBadBareUrl } from "./bare-url";
import { parseMarkdown, type MarkdownRoot } from "./markdown";
import { TONES, type Tone } from "./tone";

// ICONS の値は、lucide のアイコンの名前にする。
// 先頭の 4 つは、TONES の problem・key・ok・unknown と同じ意味のアイコンを、この順に置く。
// apps/api/src/mcp/descriptions.ts と shared/screen-text/ja.ts の icon が、この並びを前提にする。
export const ICONS = [
  "triangle-alert",
  "star",
  "circle-check",
  "circle-question-mark",
  "circle-x",
  "circle-dashed",
  "hourglass",
  "clock",
  "calendar",
  "file-text",
  "folder",
  "git-pull-request",
  "japanese-yen",
  "user",
  "lock",
  "link",
  "lightbulb",
  "flag",
  "scale",
  "ban",
] as const;
export type IconName = (typeof ICONS)[number];

export const isTone = (v: unknown): v is Tone =>
  typeof v === "string" && (TONES as readonly string[]).includes(v);
export const isIconName = (v: unknown): v is IconName =>
  typeof v === "string" && (ICONS as readonly string[]).includes(v);

export type Notation = { tone: Tone } | { icon: IconName };

const TONE_FORM = `write :tone[text]{tone} with one tone of ${TONES.join(", ")}`;
const ICON_FORM = `write :icon{name=…} with one name of ${ICONS.join(", ")}`;

export function judgeDirective(node: TextDirective): Judged {
  const attributes: Record<string, string> = {};
  for (const [k, v] of Object.entries(node.attributes ?? {})) {
    if (typeof v === "string") {
      attributes[k] = v;
    }
  }
  return node.name === "icon"
    ? judgeIcon(node, attributes)
    : judgeTone(node, attributes);
}

type Judged = { ok: true; notation: Notation } | { ok: false; reason: string };

function judgeIcon(
  node: TextDirective,
  attributes: Record<string, string>,
): Judged {
  if (node.children.length > 0) {
    return { ok: false, reason: `:icon takes no text in []; ${ICON_FORM}` };
  }
  const keys = Object.keys(attributes);
  if (keys.length !== 1 || keys[0] !== "name") {
    return { ok: false, reason: `:icon takes only name in {}; ${ICON_FORM}` };
  }
  if (!isIconName(attributes.name)) {
    return {
      ok: false,
      reason: `${attributes.name} is not an icon name; ${ICON_FORM}`,
    };
  }
  return { ok: true, notation: { icon: attributes.name } };
}

// shared/markdown.ts は名前が tone と icon のものだけをディレクティブにするので、icon でなければ tone として判定する。
function judgeTone(
  node: TextDirective,
  attributes: Record<string, string>,
): Judged {
  if (node.children.length === 0 || toString(node.children).trim() === "") {
    return { ok: false, reason: `:tone needs the text in []; ${TONE_FORM}` };
  }
  const keys = Object.keys(attributes);
  const [key] = keys;
  if (keys.length !== 1 || key === undefined || attributes[key] !== "") {
    return {
      ok: false,
      reason: `:tone takes only the tone in {}; ${TONE_FORM}`,
    };
  }
  if (!isTone(key)) {
    return { ok: false, reason: `${key} is not a tone; ${TONE_FORM}` };
  }
  return { ok: true, notation: { tone: key } };
}

// BadNotation の escape を true にするのは、source の先頭の : を \: に替えれば、reason の誤りが無くなるときだけ。

export interface BadNotation {
  source: string;
  reason: string;
  escape: boolean;
  keepEnd?: true;
}

type Node = MarkdownRoot | MarkdownRoot["children"][number];

const MISWRITTEN: { pattern: RegExp; reason: string; upper?: true }[] = [
  {
    pattern: /(?<!\\):(tone|icon)[[{]/giu,
    reason: "write the name in lowercase",
    upper: true,
  },
  {
    pattern: /(?<!\\):(tone|icon)[ \t\u{3000}]+[[{]/gu,
    reason: "write [ or { right after the name, with no space",
  },
  {
    pattern: /(?<!\\):(tone|icon)[［｛]|：(tone|icon)[[{［｛]/gu,
    reason: "write the notation with ASCII : [ ] { }, not full-width ones",
  },
];

const nameOf = (m: RegExpExecArray) => m[1] ?? m[2] ?? "";

function badInText(
  start: number,
  end: number,
  body: string,
): BadNotation | undefined {
  const src = body.slice(start, end);
  let first: { index: number; name: string; reason: string } | undefined;
  for (const { pattern, reason, upper } of MISWRITTEN) {
    const m = [...src.matchAll(pattern)].find(
      (x) => !upper || nameOf(x) !== nameOf(x).toLowerCase(),
    );
    if (m && (first === undefined || m.index < first.index)) {
      first = { index: m.index, name: nameOf(m), reason };
    }
  }
  if (first === undefined) {
    return undefined;
  }
  const form = first.name.toLowerCase() === "icon" ? ICON_FORM : TONE_FORM;
  return {
    source: src.slice(first.index),
    reason: `${first.reason}; ${form}`,
    escape: true,
  };
}

const hasTone = (node: Node): boolean =>
  "children" in node &&
  node.children.some(
    (c) => (c.type === "textDirective" && c.name === "tone") || hasTone(c),
  );

function badDirective(
  node: TextDirective,
  start: number,
  end: number,
  body: string,
): BadNotation | undefined {
  const judged = judgeDirective(node);
  if (!judged.ok) {
    return {
      source: body.slice(start, end),
      reason: judged.reason,
      escape: true,
    };
  }
  if ("tone" in judged.notation && hasTone(node)) {
    return {
      source: body.slice(start, end),
      reason: `:tone cannot be put in the text of another :tone; write each :tone[text]{tone} on its own`,
      escape: true,
    };
  }
  if (body[end] === "{") {
    const close = body.indexOf("}", end);
    return {
      source: body.slice(start, close === -1 ? body.length : close + 1),
      reason: String.raw`the notation takes one {} only; write the tone or the name in the first {}, or to show the { as text, write \{ or put a space before it`,
      escape: false,
    };
  }
  return undefined;
}

// autolink も含めて link の中の text で BadNotation を探さないのは、URL の : を \: にできないため。
function firstBad(
  node: Node,
  body: string,
  inLink = false,
): BadNotation | undefined {
  const bad = badAt(node, body, inLink);
  if (bad) {
    return bad;
  }
  for (const c of "children" in node ? node.children : []) {
    const inner = firstBad(c, body, inLink || node.type === "link");
    if (inner) {
      return inner;
    }
  }
  return undefined;
}

function badAt(
  node: Node,
  body: string,
  inLink: boolean,
): BadNotation | undefined {
  const start = node.position?.start.offset ?? 0;
  const end = node.position?.end.offset ?? body.length;
  if (node.type === "text") {
    return inLink ? undefined : badInText(start, end, body);
  }
  if (node.type === "definition") {
    return {
      source: body.slice(start, end),
      reason: String.raw`a link reference definition ([label]: url) shows nothing on the screen; write the link as [text](url), or escape the [ as \[ to show the line as written`,
      escape: false,
    };
  }
  return node.type === "textDirective"
    ? badDirective(node, start, end, body)
    : undefined;
}

export function findBadNotation(body: string): BadNotation | undefined {
  const root = parseMarkdown(body);
  const bad = firstBad(root, body);
  if (bad) {
    return bad;
  }
  const url = findBadBareUrl(root, body);
  return url && { ...url, escape: false, keepEnd: true };
}

// findNotationInLine に渡す文字列は Markdown として render せず \: の \ も残るので、前に \ があっても返す。
const NOTATION_START = /:(?:tone\[|icon\{)/u;

export const findNotationInLine = (line: string): string | undefined =>
  NOTATION_START.exec(line)?.[0];
