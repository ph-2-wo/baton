import type { ScreenScope } from "../../../../shared/model/responses";
import type { ItemKind } from "./api";
import { itemRowId } from "./rows";

// count を React の state にしないのは、screenQuery の queryFn が、読み込みを始めたときの値を読むため。
let count = 0;

export const leaveCount = (): number => count;

export function countLeave() {
  count += 1;
}

let stayed = 0;

export const lastStay = (): number => stayed;

export function stayHere() {
  stayed = count;
}

interface ReadStart {
  seq: number;
  left: number;
}

// useScreenPlace は、screenQuery の data が setQueryData でなく読み込みで変わったかを、seq で見分ける。
const readStarts = new Map<string, ReadStart>();
let readSeq = 0;
const readKey = (sessionId: string, scope: ScreenScope) =>
  `${sessionId}/${scope}`;

export const lastReadStart = (sessionId: string, scope: ScreenScope) =>
  readStarts.get(readKey(sessionId, scope));

type PressSeqsByRowId = Map<string, Set<number>>;

// pressed を React の state にしないのは、書く useChoice・useDone へ、useScreenPlace の state を渡す道が無いため。
const pressed = new Map<string, PressSeqsByRowId>();
let pressSeq = 0;

// putChoice・putDone の応答を待たずに呼ぶ。
// useChangeFeed が受けた通知で始まる screenQuery の refetch が、putChoice・putDone の応答より先に返りうるため。
export function pressRow(
  sessionId: string,
  scope: ScreenScope,
  kind: ItemKind,
  seq: number,
): () => void {
  stayHere();
  const key = readKey(sessionId, scope);
  const id = itemRowId(kind, seq);
  const rows: PressSeqsByRowId =
    pressed.get(key) ?? new Map<string, Set<number>>();
  const n = ++pressSeq;
  rows.set(id, (rows.get(id) ?? new Set()).add(n));
  pressed.set(key, rows);
  return () => {
    const presses = pressed.get(key)?.get(id);
    presses?.delete(n);
    if (presses?.size === 0) {
      pressed.get(key)?.delete(id);
    }
  };
}

export const pressedRows = (
  sessionId: string,
  scope: ScreenScope,
): ReadonlySet<string> =>
  new Set(pressed.get(readKey(sessionId, scope))?.keys());

export function forgetPressed(sessionId: string, scope: ScreenScope) {
  pressed.delete(readKey(sessionId, scope));
}

export function countHide() {
  countLeave();
  pressed.clear();
}

export async function readCountingLeaves<T>(
  sessionId: string,
  scope: ScreenScope,
  signal: AbortSignal,
  load: () => Promise<T>,
): Promise<T> {
  const left = count;
  const data = await load();
  // 取り消された読み込みの load の返り値は、screenQuery の data に入らないので、readStarts に入れない。
  if (!signal.aborted) {
    readSeq += 1;
    readStarts.set(readKey(sessionId, scope), { seq: readSeq, left });
  }
  return data;
}
