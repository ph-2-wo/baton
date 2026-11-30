import { itemAt } from "../../../../shared/diff";
import { parseBody, type MdNode } from "./termPlan";
import { WORD_JOINER, ZERO_WIDTH_SPACE } from "./notation";
import {
  compareBlocks,
  isChanged,
  type BlockChange,
  type OldSentence,
} from "./sentences";

const SKIP = new Set([
  "code",
  "html",
  "image",
  "imageReference",
  "definition",
  "thematicBreak",
  "yaml",
  "toml",
]);
const TEXT_BLOCK = new Set(["paragraph", "heading", "tableCell"]);
// INVISIBLE に当たる text node は、notation.ts の markUp が notationMark の前と中に置いたもの。
const INVISIBLE = new RegExp(`^[${WORD_JOINER}${ZERO_WIDTH_SPACE}]*$`, "u");

interface TextBlock {
  host: MdNode;
  text: string;
}

interface Collecting {
  readonly blocks: TextBlock[];
  readonly byNode: Map<MdNode, TextBlock>;
}

interface Enclosing {
  readonly block: MdNode;
  readonly host: MdNode;
  readonly list: MdNode | undefined;
}

function addText(c: Collecting, outer: Enclosing, value: string): void {
  let b = c.byNode.get(outer.block);
  if (b === undefined) {
    b = { host: outer.host, text: "" };
    c.byNode.set(outer.block, b);
    c.blocks.push(b);
  }
  b.text += value;
}

function enclosingOf(node: MdNode, child: MdNode, outer: Enclosing): Enclosing {
  if (TEXT_BLOCK.has(child.type)) {
    const host =
      child.type === "paragraph" &&
      node.type === "listItem" &&
      outer.list !== undefined
        ? outer.list
        : child;
    return { block: child, host, list: outer.list };
  }
  return { ...outer, list: child.type === "list" ? child : outer.list };
}

function walk(c: Collecting, node: MdNode, outer: Enclosing): void {
  for (const child of node.children ?? []) {
    if (SKIP.has(child.type)) {
      continue;
    }
    if (child.type === "text" || child.type === "inlineCode") {
      const value = child.value ?? "";
      if (!INVISIBLE.test(value)) {
        addText(c, outer, value);
      }
      continue;
    }
    walk(c, child, enclosingOf(node, child, outer));
  }
}

function collect(tree: MdNode): TextBlock[] {
  const c: Collecting = { blocks: [], byNode: new Map() };
  walk(c, tree, { block: tree, host: tree, list: undefined });
  return c.blocks;
}

const encodeOld = (old: readonly OldSentence[]): string =>
  JSON.stringify(
    old.map((s) => s.parts.map((p) => [p.text, p.struck ? 1 : 0])),
  );

export function decodeOld(value: unknown): OldSentence[] {
  try {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- data-old は encodeOld が書いた文字列で、形が違えば map が投げ、下の catch で空にする。
    const rows = JSON.parse(String(value)) as [string, number][][];
    return Array.isArray(rows)
      ? rows.map((r) => ({
          parts: r.map(([t, s]) => ({ text: t, struck: s === 1 })),
        }))
      : [];
  } catch {
    return [];
  }
}

function hostsOf(
  now: readonly TextBlock[],
  marks: readonly BlockChange[],
): Map<MdNode, OldSentence[]> {
  const hosts = new Map<MdNode, OldSentence[]>();
  for (const [k, block] of now.entries()) {
    const mark = itemAt(marks, k);
    if (isChanged(mark)) {
      hosts.set(block.host, [...(hosts.get(block.host) ?? []), ...mark.old]);
    }
  }
  return hosts;
}

/** tree を直接書き換える。 */
export function markChanges(tree: MdNode, before: MdNode): void {
  const old = collect(before);
  const now = collect(tree);
  const marks = compareBlocks(
    old.map((b) => b.text),
    now.map((b) => b.text),
  );
  if (marks === null) {
    return;
  }
  for (const [host, sentences] of hostsOf(now, marks)) {
    host.data = {
      ...host.data,
      hProperties: {
        ...host.data?.hProperties,
        dataChange: "1",
        ...(sentences.length > 0 ? { dataOld: encodeOld(sentences) } : {}),
      },
    };
  }
}

export function remarkChanges(options: { before?: string } = {}) {
  const before = options.before;
  return (tree: MdNode) => {
    if (before !== undefined) {
      // before も tree と同じ規則で文字を集めるため、remarkNotation を通したのと同じ mdast を作る parseBody で読む。
      markChanges(tree, parseBody(before));
    }
  };
}
