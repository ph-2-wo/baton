// mermaid（12.3.0 で確かめた）は、同じ親の下で並ぶ subgraph を、どの向きの図でも書いた順と逆に並べる。
// 矢印でつながった subgraph は、書き順を入れ替えても並びが変わらないので、図による見分けはしない。
const HEADER = /^\s*(?:flowchart|graph)\b/u;
const SUBGRAPH = /^\s*subgraph\b/u;
const END = /^\s*end\s*$/u;
const FRONTMATTER = /^\s*---\s*$/u;

type Item = string | string[];

// 返す end は、閉じた end の行の位置。
// 閉じずに尽きたら、end は lines.length。
function readBody(
  lines: readonly string[],
  start: number,
): { out: string[]; end: number } | null {
  const items: Item[] = [];
  let i = start;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (END.test(line)) {
      break;
    }
    if (SUBGRAPH.test(line)) {
      const body = readBody(lines, i + 1);
      if (body === null || body.end >= lines.length) {
        return null;
      }
      items.push([line, ...body.out, lines[body.end] ?? ""]);
      i = body.end + 1;
      continue;
    }
    items.push(line);
    i += 1;
  }
  const blocks = items.filter((x) => typeof x !== "string").reverse();
  let next = 0;
  const out = items.flatMap((x) => {
    if (typeof x === "string") {
      return [x];
    }
    const block = blocks[next] ?? x;
    next += 1;
    return block;
  });
  return { out, end: i };
}

// 閉じていない frontmatter なら null。
function bodyStart(lines: readonly string[]): number | null {
  const first = lines.findIndex((l) => l.trim() !== "");
  if (first === -1 || !FRONTMATTER.test(lines[first] ?? "")) {
    return 0;
  }
  const close = lines.findIndex((l, i) => i > first && FRONTMATTER.test(l));
  return close === -1 ? null : close + 1;
}

export function withSubgraphOrder(code: string): string {
  const lines = code.split("\n");
  const start = bodyStart(lines);
  if (start === null) {
    return code;
  }
  const head = lines
    .slice(start)
    .find((l) => l.trim() !== "" && !l.trimStart().startsWith("%%"));
  if (head === undefined || !HEADER.test(head)) {
    return code;
  }
  const body = readBody(lines, start);
  // 深さの合わない end があれば、書き換えずに mermaid に任せる。
  if (body === null || body.end < lines.length) {
    return code;
  }
  return [...lines.slice(0, start), ...body.out].join("\n");
}
