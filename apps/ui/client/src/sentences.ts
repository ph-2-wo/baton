import {
  createSegmenter,
  itemAt,
  tokenizeByWords,
} from "../../../../shared/diff";
import { pairDiff } from "../../../../shared/inline-diff";
import { lcsPairs, tokenDiff } from "../../../../shared/text-diff";
import { similarPairs } from "./similarPairs";

const MAX_PAIRS = 400;

interface OldPart {
  readonly text: string;
  readonly struck: boolean;
}

export interface OldSentence {
  readonly parts: readonly OldPart[];
}

export interface BlockChange {
  whole: boolean;
  old: OldSentence[];
  added: boolean;
}

export const isChanged = (c: BlockChange): boolean =>
  c.whole || c.old.length > 0 || c.added;

interface Unit {
  readonly text: string;
  readonly block: number;
}

// SENTENCE は、Intl.Segmenter が無い端末のための分け方。
const SENTENCE = /[^。！？]+(?:[。！？]+[」』）)]*)?|[。！？]+[」』）)]*/gu;

// OPEN_END に当たる segment を次とつなぐのは、UAX #29 の分割は、半角の ? ! の直後に空白の無い所でも文を切ることがあるため。
// 例は、URL の ?x=1 や a?.b。
const OPEN_END = /[?!]$/u;

/**
 * 文の前後の空白は、segmenter があってもなくても、文に含めない。
 */
export function splitSentences(
  line: string,
  segmenter: Intl.Segmenter | null,
): string[] {
  if (segmenter === null) {
    return (line.match(SENTENCE) ?? [])
      .map((sentence) => sentence.trim())
      .filter((sentence) => sentence !== "");
  }
  const pieces: string[] = [];
  let carry = "";
  for (const { segment } of segmenter.segment(line)) {
    const piece = carry + segment;
    if (OPEN_END.test(piece)) {
      carry = piece;
    } else {
      pieces.push(piece);
      carry = "";
    }
  }
  if (carry !== "") {
    pieces.push(carry);
  }
  return pieces.map((s) => s.trim()).filter((s) => s !== "");
}

let sentenceSegmenter: Intl.Segmenter | null | undefined;
function lineUnits(line: string, block: number): Unit[] {
  sentenceSegmenter ??= createSegmenter("sentence");
  return splitSentences(line, sentenceSegmenter).map((text) => ({
    text,
    block,
  }));
}

function unitsOf(blocks: readonly string[]): Unit[] {
  const units: Unit[] = [];
  for (const [block, text] of blocks.entries()) {
    for (const line of text.split("\n")) {
      units.push(...lineUnits(line, block));
    }
  }
  return units;
}

function sentenceChange(
  oldText: string,
  newText: string,
): { parts: OldPart[]; added: boolean } | null {
  const diff = tokenDiff(tokenizeByWords(oldText), tokenizeByWords(newText));
  if (diff === null) {
    return null;
  }
  const parts: OldPart[] = [];
  let added = false;
  for (const p of diff) {
    if (p.kind === "same") {
      parts.push({ text: p.text, struck: false });
    } else if (p.kind === "del") {
      parts.push({ text: p.text, struck: p.text.trim() !== "" });
    } else if (p.text.trim() !== "") {
      added = true;
    }
  }
  return { parts, added };
}

// order の値は、finish が BlockChange の old を oldBlocks の中の順に並べ直すのに使う、ou の添字。
interface Comparing {
  readonly ou: readonly Unit[];
  readonly nu: readonly Unit[];
  readonly out: BlockChange[];
  readonly order: Map<OldSentence, number>;
  readonly state: string[];
}

function markGone(c: Comparing, y: number, oi: number): void {
  const u = itemAt(c.nu, y);
  const sentence = { parts: [{ text: itemAt(c.ou, oi).text, struck: true }] };
  const change = itemAt(c.out, u.block);
  change.old.push(sentence);
  c.order.set(sentence, oi);
}

// false を返すのは組にしなかったときで、そのとき c は書き換えない。
function markPair(c: Comparing, oi: number, ni: number): boolean {
  const u = itemAt(c.nu, ni);
  const change = sentenceChange(itemAt(c.ou, oi).text, u.text);
  if (change === null) {
    return false;
  }
  c.state[ni] = "pair";
  const block = itemAt(c.out, u.block);
  block.added ||= change.added;
  const sentence = { parts: change.parts };
  block.old.push(sentence);
  c.order.set(sentence, oi);
  return true;
}

function pairGap(c: Comparing, oi: number, m: number, ni: number, p: number) {
  const sims = c.ou
    .slice(oi, oi + m)
    .map((o) =>
      c.nu
        .slice(ni, ni + p)
        .map((n) => pairDiff(o.text, n.text)?.similarity ?? 0),
    );
  const paired = new Set<number>();
  for (const [x, y] of similarPairs(sims, m, p)) {
    if (markPair(c, oi + x, ni + y)) {
      paired.add(x);
    }
  }
  for (let k = 0; k < m; k++) {
    if (!paired.has(k)) {
      markGone(c, ni + Math.min(p - 1, Math.floor((k * p) / m)), oi + k);
    }
  }
}

function markGap(
  c: Comparing,
  oi: number,
  oEnd: number,
  ni: number,
  nEnd: number,
): void {
  const m = oEnd - oi;
  const p = nEnd - ni;
  if (m > 0 && p > 0 && m * p <= MAX_PAIRS) {
    pairGap(c, oi, m, ni, p);
  } else if (m > 0 && c.nu.length > 0) {
    for (let k = 0; k < m; k++) {
      markGone(c, ni > 0 ? ni - 1 : 0, oi + k);
    }
  }
}

function finish(c: Comparing): BlockChange[] {
  for (const [y, u] of c.nu.entries()) {
    if (c.state[y] === "new") {
      itemAt(c.out, u.block).added = true;
    }
  }
  const wholeBlock = c.out.map((_, block) => {
    const states = c.nu.flatMap((u, y) =>
      u.block === block ? [c.state[y]] : [],
    );
    return states.length > 0 && states.every((s) => s === "new");
  });
  for (const [block, change] of c.out.entries()) {
    if (wholeBlock[block]) {
      change.whole = true;
      change.added = false;
    }
    change.old.sort((a, b) => (c.order.get(a) ?? 0) - (c.order.get(b) ?? 0));
  }
  return c.out;
}

/**
 * 文の並びが大きすぎて比べられないときは null を返す。
 */
export function compareBlocks(
  oldBlocks: readonly string[],
  newBlocks: readonly string[],
): BlockChange[] | null {
  const ou = unitsOf(oldBlocks);
  const nu = unitsOf(newBlocks);
  const anchors = lcsPairs(
    ou.map((u) => u.text),
    nu.map((u) => u.text),
  );
  if (anchors === null) {
    return null;
  }
  const c: Comparing = {
    ou,
    nu,
    out: newBlocks.map(() => ({
      whole: false,
      old: [],
      added: false,
    })),
    order: new Map(),
    state: nu.map(() => "new"),
  };
  for (const [, y] of anchors) {
    c.state[y] = "same";
  }
  let oi = 0;
  let ni = 0;
  for (const [x, y] of anchors) {
    markGap(c, oi, x, ni, y);
    oi = x + 1;
    ni = y + 1;
  }
  markGap(c, oi, ou.length, ni, nu.length);
  return finish(c);
}
