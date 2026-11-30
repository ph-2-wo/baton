import { parseMarkdown } from "../../../../shared/markdown";
import type { ScreenTerm } from "../../../../shared/model/requests";
import { itemAt } from "../../../../shared/diff";
import { applyNotation } from "./notation";

export interface MdNode {
  type: string;
  value?: string | undefined;
  children?: MdNode[] | undefined;
  data?:
    | {
        hName?: string | undefined;
        hProperties?: Record<string, unknown> | undefined;
      }
    | undefined;
}

// mdast に残る textDirective のノードは、notation.ts が受け付けた :tone と :icon の text directive だけ。
const SKIP = new Set([
  "code",
  "link",
  "linkReference",
  "html",
  "image",
  "imageReference",
  "definition",
  "textDirective",
]);

const WORD_CHAR = /\w/u;
const startsWord = (term: string) => /^\w/u.test(term);
const endsWord = (term: string) => /\w$/u.test(term);

const text = (value: string): MdNode => ({ type: "text", value });

// dataTerm は、Markdown.tsx の components の span が読んで TermMark にする。
const mark = (term: string, children: MdNode[]): MdNode => ({
  type: "glossaryTerm",
  data: { hName: "span", hProperties: { className: ["gl"], dataTerm: term } },
  children,
});

const byLength = (terms: Iterable<string>) =>
  [...terms].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));

interface Marking {
  readonly pending: Set<string>;
  readonly marked: Set<string>;
  readonly sorted: readonly string[];
}

const matchAt = (m: Marking, value: string, pos: number): string | undefined =>
  m.sorted.find((t) => {
    if (!m.pending.has(t) || !value.startsWith(t, pos)) {
      return false;
    }
    if (startsWord(t) && pos > 0 && WORD_CHAR.test(value.charAt(pos - 1))) {
      return false;
    }
    const end = pos + t.length;
    return !(
      endsWord(t) &&
      end < value.length &&
      WORD_CHAR.test(value.charAt(end))
    );
  });

const take = (m: Marking, term: string) => {
  m.pending.delete(term);
  m.marked.add(term);
};

function split(m: Marking, value: string): MdNode[] | undefined {
  const out: MdNode[] = [];
  let from = 0;
  let pos = 0;
  while (pos < value.length && m.pending.size > 0) {
    const term = matchAt(m, value, pos);
    if (term === undefined) {
      pos++;
      continue;
    }
    if (pos > from) {
      out.push(text(value.slice(from, pos)));
    }
    out.push(mark(term, [text(term)]));
    take(m, term);
    pos += term.length;
    from = pos;
  }
  if (out.length === 0) {
    return undefined;
  }
  if (from < value.length) {
    out.push(text(value.slice(from)));
  }
  return out;
}

function visit(m: Marking, parent: MdNode): void {
  const children = parent.children;
  if (!children) {
    return;
  }
  for (let i = 0; i < children.length && m.pending.size > 0; i++) {
    const node = itemAt(children, i);
    if (SKIP.has(node.type)) {
      continue;
    }
    if (node.type === "text") {
      const pieces = split(m, node.value ?? "");
      if (pieces) {
        children.splice(i, 1, ...pieces);
        i += pieces.length - 1;
      }
    } else if (node.type === "inlineCode") {
      const term = node.value;
      if (term !== undefined && m.pending.has(term)) {
        take(m, term);
        children[i] = mark(term, [node]);
      }
    } else {
      visit(m, node);
    }
  }
}

function markTree(tree: MdNode, terms: readonly string[]): Set<string> {
  const pending = new Set(terms.filter((t) => t.length > 0));
  const m: Marking = { pending, marked: new Set(), sorted: byLength(pending) };
  visit(m, tree);
  return m.marked;
}

export function remarkGlossary(options: { terms?: readonly string[] } = {}) {
  const terms = options.terms ?? [];
  return (tree: MdNode) => {
    if (terms.length > 0) {
      markTree(tree, terms);
    }
  };
}

// Markdown.tsx の remarkPlugins と同じ parse で mdast にし、term の照合に関わらない remark-breaks は通さない。
export function parseBody(source: string): MdNode {
  const tree: MdNode = parseMarkdown(source);
  applyNotation(tree, source);
  return tree;
}

export function planTerms(
  sources: readonly (string | null)[],
  glossary: readonly string[],
): string[][] {
  const remaining = new Set(glossary);
  return sources.map((source) => {
    if (source === null || remaining.size === 0) {
      return [];
    }
    const marked = [...markTree(parseBody(source), [...remaining])];
    for (const t of marked) {
      remaining.delete(t);
    }
    return marked;
  });
}

export function groupTerms(
  terms: readonly ScreenTerm[],
  sessionId: string,
  workspace: string,
): Map<string, ScreenTerm[]> {
  const rank = (t: ScreenTerm) => {
    if (t.session_id === sessionId) {
      return 0;
    }
    return t.workspace === workspace ? 1 : 2;
  };
  const grouped = new Map<string, ScreenTerm[]>();
  for (const t of terms) {
    grouped.set(t.term, [...(grouped.get(t.term) ?? []), t]);
  }
  for (const bodies of grouped.values()) {
    bodies.sort((a, b) => rank(a) - rank(b) || a.id - b.id);
  }
  return grouped;
}
