// shared/notation.ts から読まれ、apps/ui/client のバンドルにも入るので、zod を読まない。
import { toString } from "mdast-util-to-string";
import type { MarkdownRoot } from "./markdown";

type Node = MarkdownRoot | MarkdownRoot["children"][number];
type Link = Extract<Node, { type: "link" }>;

interface BadBareUrl {
  source: string;
  reason: string;
}

const FIX = "wrap only the URL in < and >, or write it as [text](url)";
const WWW_FIX = `write https:// before www., then ${FIX}`;

// mdast-util-gfm-autolink-literal が text を分けて作る link には position が無い。
// その link は、どれも [] と <> で括っていない URL なので、link の文字を source にする。
function bareUrlSource(link: Link, body: string): string | undefined {
  if (link.position === undefined) {
    return toString(link);
  }
  const source = body.slice(
    link.position.start.offset,
    link.position.end.offset,
  );
  return source.startsWith("<") || source.startsWith("[") ? undefined : source;
}

// position のある link は、\< を除くため、前の兄弟の text でなく body で見る。
// position の無い link は、body のどこにあるかが分からないので、前の兄弟の text で見る。
function followsAngle(
  link: Link,
  before: Node | undefined,
  body: string,
): boolean {
  if (link.position === undefined) {
    return before?.type === "text" && before.value.endsWith("<");
  }
  const start = link.position.start.offset ?? 0;
  return body[start - 1] === "<" && body[start - 2] !== "\\";
}

function badLink(
  link: Link,
  before: Node | undefined,
  body: string,
): BadBareUrl | undefined {
  const source = bareUrlSource(link, body);
  if (source === undefined) {
    return undefined;
  }
  const fix = /^www\./iu.test(source) ? WWW_FIX : FIX;
  if (followsAngle(link, before, body)) {
    return {
      source: `<${source}`,
      reason: `a < before a URL makes a link only when a > closes it and the URL starts with a scheme such as https:// and has no spaces; ${fix}`,
    };
  }
  if (/\P{ASCII}/u.test(source)) {
    return {
      source,
      reason: `a bare URL becomes a link up to the next space or <, so one with non-ASCII characters is not accepted; ${fix}`,
    };
  }
  return undefined;
}

export function findBadBareUrl(
  node: Node,
  body: string,
): BadBareUrl | undefined {
  const children: Node[] = "children" in node ? node.children : [];
  for (const [i, c] of children.entries()) {
    const bad =
      c.type === "link"
        ? badLink(c, children[i - 1], body)
        : findBadBareUrl(c, body);
    if (bad) {
      return bad;
    }
  }
  return undefined;
}
