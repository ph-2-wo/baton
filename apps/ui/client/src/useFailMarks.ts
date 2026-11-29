// clear は、key と value が put のときと同じ操作が成功したときに呼ぶ。
// key が指すものが無くなったときは、value に関わらず drop を呼ぶ。
import { useState } from "react";

export function useFailMarks<K, V = true>() {
  const [marks, setMarks] = useState<ReadonlyMap<K, V>>(() => new Map());
  const update = (f: (m: Map<K, V>) => void) => {
    setMarks((prev) => {
      const next = new Map(prev);
      f(next);
      return next.size === prev.size &&
        [...next].every(([k, v]) => prev.get(k) === v)
        ? prev
        : next;
    });
  };
  return {
    marks,
    put: (key: K, value: V) => {
      update((m) => {
        m.set(key, value);
      });
    },
    clear: (key: K, value: V) => {
      update((m) => {
        if (m.get(key) === value) {
          m.delete(key);
        }
      });
    },
    drop: (key: K) => {
      update((m) => {
        m.delete(key);
      });
    },
    reset: () => {
      setMarks(new Map());
    },
  };
}
