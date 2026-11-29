// queries.ts の refetchOnWindowFocus が React の外から isHeld を呼ぶので、reasons を module の変数に置く。
const reasons = new Set<string>();

export function setHold(reason: string, on: boolean) {
  if (on) {
    reasons.add(reason);
  } else {
    reasons.delete(reason);
  }
}

export const isHeld = () => reasons.size > 0;
