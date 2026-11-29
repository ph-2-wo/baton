import { useMemo } from "react";
import { diffLines } from "../../../../shared/diff";
import { inlineDiffRows } from "../../../../shared/inline-diff";
import type { Part } from "../../../../shared/model/card";

type DiffPart = Extract<Part, { part: "diff" }>;

const CLASS = { add: "a", del: "d", context: undefined } as const;

export function DiffView({ p }: { p: DiffPart }) {
  const rows = useMemo(() => inlineDiffRows(diffLines(p.diff)), [p.diff]);
  return (
    <div className="dpart">
      <p className="file">{p.file}</p>
      <div className="diff">
        {rows.map((row, i) => (
          // eslint-disable-next-line @eslint-react/no-array-index-key -- 差分の行と行の中の区切りは、部品の差分の文字列から作る並びで、後から変わらない。
          <div key={i} className={CLASS[row.kind]}>
            {row.segments ? (
              <>
                {row.line[0]}
                {row.segments.map((s, k) =>
                  s.changed ? (
                    // eslint-disable-next-line @eslint-react/no-array-index-key -- 上と同じ理由。
                    <span key={k} className="e">
                      {s.text}
                    </span>
                  ) : (
                    s.text
                  ),
                )}
              </>
            ) : (
              row.line || " "
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
