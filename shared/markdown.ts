// カードの本文を Markdown として読む所は、どれも remarkSyntax か parseMarkdown を使う。
// 読み方を変えるときは、shared/markdown.ts だけを変える。
// 読み方がずれると、apps/ui/client が描く形と、登録のときに shared/notation.ts が確かめる形が食い違うため。
// apps/ui/client のバンドルからも読むので、zod を読まないファイルに置く。
import { directiveFromMarkdown } from "mdast-util-directive";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { cjkFriendlyExtension } from "micromark-extension-cjk-friendly";
import { gfmStrikethroughCjkFriendly } from "micromark-extension-cjk-friendly-gfm-strikethrough";
import { directive } from "micromark-extension-directive";
import { gfm } from "micromark-extension-gfm";
import type { Code, Construct, Extension, State } from "micromark-util-types";

const NAMES = new Set(["tone", "icon"]);

declare module "micromark-util-types" {
  interface TokenTypeMap {
    notationName: "notationName";
  }
}
const directiveText = directive().text?.[58];
if (directiveText === undefined || Array.isArray(directiveText)) {
  throw new Error(
    "micromark-extension-directive has no single text construct for ':'",
  );
}

const notationName: Construct = {
  partial: true,
  tokenize(effects, ok, nok) {
    let name = "";
    const inside = (code: Code): State | undefined => {
      if (code !== null && code >= 97 && code <= 122 && name.length < 4) {
        name += String.fromCodePoint(code);
        effects.consume(code);
        return inside;
      }
      if ((code === 91 || code === 123) && NAMES.has(name)) {
        effects.exit("notationName");
        return ok(code);
      }
      return nok(code);
    };
    return (code) => {
      effects.enter("notationName");
      effects.consume(code);
      return inside;
    };
  },
};

// micromark-extension-directive の text の構文は、そのまま足さず notationText で包む。
// そのままだと、NAMES のほかの「:名前」もディレクティブとして読むため。
const notationText: Construct = {
  name: "notationText",
  previous: directiveText.previous,
  tokenize(effects, ok, nok) {
    return effects.check(
      notationName,
      directiveText.tokenize.call(this, effects, ok, nok),
      nok,
    );
  },
};

const notationSyntax = (): Extension => ({ text: { 58: notationText } });

// cjkFriendlyExtension を足すのは、CommonMark のままだと「**結論。**次へ」の ** が閉じず、記号のまま出るため（https://github.com/tats-u/markdown-cjk-friendly ）。
// gfmStrikethroughCjkFriendly は gfm() の後ろに置く。
// micromark-extension-cjk-friendly-gfm-strikethrough の README が、そう求めている。
const STRIKETHROUGH = { singleTilde: false };

const syntaxExtensions = (): Extension[] => [
  gfm(STRIKETHROUGH),
  cjkFriendlyExtension(),
  gfmStrikethroughCjkFriendly(STRIKETHROUGH),
  notationSyntax(),
];
const treeExtensions = () => [gfmFromMarkdown(), directiveFromMarkdown()];

export type MarkdownRoot = ReturnType<typeof fromMarkdown>;

export const parseMarkdown = (source: string): MarkdownRoot =>
  fromMarkdown(source, {
    extensions: syntaxExtensions(),
    mdastExtensions: treeExtensions(),
  });

interface ParserData {
  micromarkExtensions?: unknown[];
  fromMarkdownExtensions?: unknown[];
}

// apps/ui/client/src/Markdown.tsx では、mdast を変える remark のプラグインより前に置く。
export function remarkSyntax(this: { data(): unknown }) {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- unified の data() は、remark-parse が読む2つの配列を持つ。
  const data = this.data() as ParserData;
  (data.micromarkExtensions ??= []).push(...syntaxExtensions());
  (data.fromMarkdownExtensions ??= []).push(...treeExtensions());
}

type MdNode = MarkdownRoot | MarkdownRoot["children"][number];

const PHRASING = new Set([
  "paragraph",
  "heading",
  "tableCell",
  "emphasis",
  "strong",
  "delete",
  "link",
  "linkReference",
  "textDirective",
]);

function textOf(node: MdNode): string {
  if (node.type === "break") {
    return " ";
  }
  if (node.type === "image" || node.type === "imageReference") {
    return node.alt ?? "";
  }
  if ("value" in node && typeof node.value === "string") {
    return node.value;
  }
  if (!("children" in node)) {
    return "";
  }
  const parts: string[] = node.children.map(textOf);
  return parts.join(PHRASING.has(node.type) ? "" : " ");
}

export const plainText = (source: string): string =>
  textOf(parseMarkdown(source));
