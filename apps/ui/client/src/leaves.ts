import type { ScreenScope } from "../../../../shared/model/responses";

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
