// apps/ui/client のバンドルからも読むので、zod を読まない。
import { parseMarkdown, type MarkdownRoot } from "./markdown";

export interface FileRef {
  path: string;
  line?: number | undefined;
  column?: number | undefined;
}

export const FILE_OPEN_WAYS = ["reveal", "open"] as const;
export type FileOpenWay = (typeof FILE_OPEN_WAYS)[number];

const OPENER_OSES = ["mac", "windows", "linux"] as const;
export type OpenerOs = (typeof OPENER_OSES)[number];

export const isOpenerOs = (v: unknown): v is OpenerOs =>
  OPENER_OSES.some((os) => os === v);

const WINDOWS_ABSOLUTE = /^[A-Za-z]:[\\/]/u;
const LINE_SUFFIX = /:(\d+)(?::(\d+))?$/u;
const LINE_FRAGMENT = /#L(\d+)(?:C(\d+))?(?:-L?\d+(?:C\d+)?)?$/u;
// eslint-disable-next-line no-control-regex -- パスに制御文字が入っていないかを見るための正規表現。
const CONTROL = /[\u{0}-\u{1F}\u{7F}]/u;

const isAbsolutePath = (p: string) =>
  (p.length > 1 && p.startsWith("/") && !p.startsWith("//")) ||
  WINDOWS_ABSOLUTE.test(p);

// href は、react-markdown が percent-encoding した形でも、mdast の url の書かれたままの形でも来るので、両方を同じパスに戻す。
const decoded = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

function pathOfFileUrl(href: string): string | undefined {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return undefined;
  }
  if (url.host !== "" && url.host !== "localhost") {
    return undefined;
  }
  const path = decoded(url.pathname);
  return /^\/[A-Za-z]:\//u.test(path) ? path.slice(1) : path;
}

const positive = (digits: string | undefined) => {
  const n = digits === undefined ? 0 : Number(digits);
  return n >= 1 ? n : undefined;
};

const plainPath = (href: string) =>
  isAbsolutePath(href) ? decoded(href) : undefined;

export function parseFileHref(href: string): FileRef | undefined {
  const fragment = LINE_FRAGMENT.exec(href);
  const rest = fragment ? href.slice(0, fragment.index) : href;
  const raw = /^file:/iu.test(rest) ? pathOfFileUrl(rest) : plainPath(rest);
  if (raw === undefined || CONTROL.test(raw)) {
    return undefined;
  }
  const suffix = fragment ? null : LINE_SUFFIX.exec(raw);
  const path = suffix ? raw.slice(0, suffix.index) : raw;
  if (!isAbsolutePath(path)) {
    return undefined;
  }
  const at = fragment ?? suffix;
  return { path, line: positive(at?.[1]), column: positive(at?.[2]) };
}

type MdNode = MarkdownRoot | MarkdownRoot["children"][number];

function collectUrls(node: MdNode, into: string[]) {
  if (node.type === "link" || node.type === "definition") {
    into.push(node.url);
  }
  if ("children" in node) {
    for (const child of node.children) {
      collectUrls(child, into);
    }
  }
}

export function filePathsIn(markdown: string): string[] {
  const urls: string[] = [];
  collectUrls(parseMarkdown(markdown), urls);
  return urls.flatMap((url) => {
    const ref = parseFileHref(url);
    return ref === undefined ? [] : [ref.path];
  });
}
