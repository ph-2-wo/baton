import { useState } from "react";
import type { ScreenExample } from "../../../../shared/model/responses";

export interface ListedRow {
  example: ScreenExample;
  removed: boolean;
  sending: boolean;
}

// ScreenExample の id を使わないのは、外した例を付け直すと、別の id になるため。
export const rowKey = (x: ScreenExample) =>
  `${x.session_id}/${x.kind}/${x.seq}`;

// sending の行の removed を変えないのは、ほかの行の書き込みで examples が変わっても、update で入れた値を保つため。
function listed(
  rows: readonly ListedRow[],
  examples: readonly ScreenExample[],
): ListedRow[] {
  const live = new Map(examples.map((x) => [rowKey(x), x]));
  const known = new Set(rows.map((r) => rowKey(r.example)));
  return [
    ...rows.map((row) => {
      const now = live.get(rowKey(row.example));
      return {
        ...row,
        example: now ?? row.example,
        removed: row.sending ? row.removed : now === undefined,
      };
    }),
    ...examples
      .filter((x) => !known.has(rowKey(x)))
      .map((example) => ({ example, removed: false, sending: false })),
  ];
}

// update は、examples がサーバーの返事を反映する前の、押した直後の見た目に使う。
export function useListedExamples(
  open: boolean,
  examples: readonly ScreenExample[],
) {
  const [list, setList] = useState<{
    from: readonly ScreenExample[];
    rows: readonly ListedRow[];
  } | null>(null);
  if (open && list?.from !== examples) {
    setList({ from: examples, rows: listed(list?.rows ?? [], examples) });
  }
  if (!open && list !== null) {
    setList(null);
  }
  const update = (key: string, to: Partial<ListedRow>) => {
    setList(
      (l) =>
        l && {
          ...l,
          rows: l.rows.map((r) =>
            rowKey(r.example) === key ? { ...r, ...to } : r,
          ),
        },
    );
  };
  return { rows: list?.rows ?? null, update };
}
