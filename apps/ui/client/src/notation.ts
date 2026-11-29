import type { TextDirective } from "mdast-util-directive";
import { itemAt } from "../../../../shared/diff";
import { judgeDirective, type Notation } from "../../../../shared/notation";

interface MdNode {
  type: string;
  value?: string | undefined;
  children?: MdNode[] | undefined;
  position?:
    | {
        start: { offset?: number | undefined };
        end: { offset?: number | undefined };
      }
    | undefined;
  data?: Record<string, unknown> | undefined;
}

// notationMark と notationLabel の先頭の文字の間で改行させないよう、.ih の中の末尾に WORD_JOINER を置く。
// .ih の nowrap で足りないのは、2つの文字の間の soft wrap opportunity を、共通の祖先の white-space で決めるため。
export const WORD_JOINER = "\u{2060}";
// ZERO_WIDTH_SPACE は、「（」の直後のような soft wrap opportunity の無い所でも、notationMark の前で改行できるようにする。
export const ZERO_WIDTH_SPACE = "\u{200B}";

const text = (value: string): MdNode => ({ type: "text", value });
const offsets = (n: MdNode | undefined) => {
  const s = n?.position?.start.offset;
  const e = n?.position?.end.offset;
  return s === undefined || e === undefined ? undefined : { s, e };
};

// position が無いノードは parser が作ったものでなく、src の中に元の文字列が無い。
function restore(node: MdNode, src: string): MdNode[] {
  const children = node.children ?? [];
  const at = offsets(node);
  if (!at) {
    return children;
  }
  const first = offsets(children[0]);
  const last = offsets(children.at(-1));
  if (!first || !last) {
    return [text(src.slice(at.s, at.e))];
  }
  return [
    text(src.slice(at.s, first.s)),
    ...children,
    text(src.slice(last.e, at.e)),
  ].filter((n) => n.type !== "text" || n.value !== "");
}

function markUp(node: MdNode, n: Notation) {
  if ("icon" in n) {
    node.data = {
      hName: "span",
      hProperties: { className: ["ig"], dataIcon: n.icon },
    };
    node.children = [];
    return;
  }
  node.data = {
    hName: "span",
    hProperties: { className: ["ic", `t-${n.tone}`] },
  };
  node.children = [
    text(ZERO_WIDTH_SPACE),
    {
      type: "notationMark",
      data: {
        hName: "span",
        hProperties: { className: ["ih"], dataTone: n.tone },
      },
      children: [text(WORD_JOINER)],
    },
    {
      type: "notationLabel",
      data: { hName: "span", hProperties: { className: ["il"] } },
      children: node.children ?? [],
    },
  ];
}

function walk(parent: MdNode, src: string) {
  const children = parent.children;
  if (!children) {
    return;
  }
  let i = 0;
  while (i < children.length) {
    const node = itemAt(children, i);
    if (node.type === "textDirective") {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- type が textDirective のノードは、読み方（shared/markdown.ts）が作った TextDirective。
      const judged = judgeDirective(node as unknown as TextDirective);
      if (!judged.ok) {
        children.splice(i, 1, ...restore(node, src));
        // i を進めないのは、restore が返した node.children の中の textDirective も judgeDirective に通すため。
        continue;
      }
      markUp(node, judged.notation);
    }
    walk(node, src);
    i++;
  }
}

// applyNotation は、glossary.ts の parseBody が remark を通さずに remarkNotation と同じ mdast を作るのに使う。
export const applyNotation = (tree: MdNode, src: string) => {
  walk(tree, src);
};

export function remarkNotation() {
  return (tree: MdNode, file: { value?: unknown }) => {
    walk(tree, typeof file.value === "string" ? file.value : "");
  };
}
