import { useSyncExternalStore } from "react";

// queries.ts の refetchOnWindowFocus が React の外から isHeld を呼ぶので、reasons を module の変数に置く。
const reasons = new Set<string>();
const listeners = new Set<() => void>();

export const isHeld = () => reasons.size > 0;

export function setHold(reason: string, on: boolean) {
  const was = isHeld();
  if (on) {
    reasons.add(reason);
  } else {
    reasons.delete(reason);
  }
  if (was !== isHeld()) {
    for (const l of listeners) {
      l();
    }
  }
}

// listener は、isHeld の値が変わったときにだけ呼ばれる。
export function subscribeHold(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useHeld = () => useSyncExternalStore(subscribeHold, isHeld);
