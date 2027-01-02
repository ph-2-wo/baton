import { useMemo } from "react";
import type { EarlierVersion } from "../../../../shared/model/responses";
import { useEarlierVersions } from "./queries";
import { unreadRow, type Row } from "./rows";
import type { VersionPick } from "./versionPick";
import { viewedRow } from "./viewedRow";

export interface Earlier {
  versions: readonly EarlierVersion[];
  error: Error | null;
  // 読み込みに失敗していたときだけ、読み直す。
  retry: () => void;
}

const NO_VERSIONS: readonly EarlierVersion[] = [];

// on は、Lane が全部の行を render したままにするので、見ている行とその前後の行だけで読むために受け取る。
// pick があれば on が false でも読むのは、離れた行も、選んだバージョンの中身で出し続けるため。
export function useViewedRow(
  sessionId: string,
  row: Row,
  pick: VersionPick | null,
  on: boolean,
): { viewed: Row; earlier: Earlier } {
  const reads =
    row.kind !== "empty" && row.item.chain.length > 1 && (on || pick !== null);
  const { data, error, isError, refetch } = useEarlierVersions(
    sessionId,
    reads ? { kind: row.kind, seq: row.item.seq } : null,
  );
  const versions = data?.versions ?? NO_VERSIONS;
  const viewed = useMemo(
    () =>
      row.kind === "empty" || pick === null
        ? row
        : (viewedRow(row, versions, pick) ?? unreadRow(row, pick.view)),
    [row, versions, pick],
  );
  return {
    viewed,
    earlier: {
      versions,
      error,
      retry: () => {
        if (isError) {
          void refetch();
        }
      },
    },
  };
}
