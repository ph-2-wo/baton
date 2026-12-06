import { useCallback, useState } from "react";

// key を付けた子コンポーネントでなくこの hook で持つのは、その子の外のコンポーネントも、この state を読むため。
// key が変わったとき、effect でなく render の中で state を作り直すのは、前の key の値で1回も描かないため（https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes）。
// 返す update は、呼んだときの key が今の key と違えば、何もしない。
export function useKeyedState<T>(at: { key: string; init: () => T } | null) {
  const [state, setState] = useState<{ key: string; value: T } | null>(null);
  const key = at?.key ?? null;
  let current = state;
  if ((current?.key ?? null) !== key) {
    current = at && { key: at.key, value: at.init() };
    setState(current);
  }
  const update = useCallback(
    (f: (value: T) => T) => {
      setState((s) => (s?.key === key ? { key: s.key, value: f(s.value) } : s));
    },
    [key],
  );
  return [current === null ? null : current.value, update] as const;
}
