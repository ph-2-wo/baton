import { GitCompare } from "lucide-react";
import { BODY_LANG } from "../../../../shared/body-lang";
import type {
  EarlierVersion,
  ScreenAction,
  ScreenRequest,
} from "../../../../shared/model/responses";
import { BottomSheet } from "./BottomSheet";
import { Chosen } from "./Chosen";
import { EarlierState } from "./EarlierState";
import { seqLabel, type Row } from "./rows";
import { LANG, useText } from "./text";
import { formatTime } from "./time";
import type { Earlier } from "./useViewedRow";
import type { OpenedFrom } from "./VersionButton";
import { cardAt, type CardAt } from "./viewedRow";
import { viewPick, type VersionPick } from "./versionPick";

type Item = ScreenAction | ScreenRequest;

function VersionRow({
  card,
  version,
  n,
  viewing,
  compared,
  onView,
  onCompare,
}: {
  card: CardAt;
  version: Pick<Item | EarlierVersion, "seq" | "title" | "created_at">;
  n: number;
  viewing: boolean;
  compared: boolean;
  onView: () => void;
  onCompare: (() => void) | undefined;
}) {
  const t = useText();
  const seq = seqLabel(version.seq);
  return (
    <li>
      <button
        type="button"
        className="xgo"
        lang={LANG}
        aria-label={t(`versions.${card}`, { n, seq })}
        aria-current={viewing}
        onClick={onView}
      >
        <span className="xcol">
          <span className="xline">
            <i className={`vmark ${card}`} aria-hidden="true" />
            <span className="id">{seq}</span>
            <span className="xtitle" lang={BODY_LANG}>
              {version.title}
            </span>
          </span>
          <time className="trepo" dateTime={version.created_at}>
            {formatTime(version.created_at)}
          </time>
        </span>
        <Chosen on={viewing} label={t("versions.viewing")} />
      </button>
      {onCompare && (
        <button
          type="button"
          className="tbtn"
          lang={LANG}
          aria-label={t("versions.compare", { n, seq })}
          aria-pressed={compared}
          onClick={onCompare}
        >
          <GitCompare strokeWidth={1.8} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

// item は今のバージョンで、now は、いま画面に出しているバージョンと比べる相手。
// stop が null なら、どの行にも CardAt の印を付けない。
function VersionRows({
  item,
  earlier,
  now,
  stop,
  onPick,
}: {
  item: Item;
  earlier: Earlier;
  now: VersionPick;
  stop: string | null;
  onPick: (pick: VersionPick | null) => void;
}) {
  const versions = [...earlier.versions, item];
  return (
    <>
      <ul className="xlist">
        {versions
          .map((version, i) => (
            <VersionRow
              key={version.seq}
              card={
                stop === null
                  ? "same"
                  : cardAt(version, earlier.versions[i - 1], stop)
              }
              version={version}
              n={item.chain.indexOf(version.seq) + 1}
              viewing={version.seq === now.view}
              compared={version.seq === now.base}
              onView={() => {
                onPick(viewPick(item, version.seq));
              }}
              onCompare={
                version.seq < now.view
                  ? () => {
                      onPick({
                        view: now.view,
                        base: version.seq === now.base ? null : version.seq,
                      });
                    }
                  : undefined
              }
            />
          ))
          .toReversed()}
      </ul>
      {versions.length < item.chain.length && (
        <EarlierState error={earlier.error} />
      )}
    </>
  );
}

// 840px 以上では、開いたまま別の行へ移れるので、from は row と違う行のスライドのことがある。
export function VersionSheet({
  open,
  from,
  row,
  viewed,
  pick,
  earlier,
  onPick,
  onClose,
}: {
  open: boolean;
  from: OpenedFrom | null;
  row: Row;
  viewed: Row;
  pick: VersionPick | null;
  earlier: Earlier;
  onPick: (pick: VersionPick | null) => void;
  onClose: () => void;
}) {
  const t = useText();
  const { item } = row;
  const about = from?.rowId === row.id ? from : null;
  const { q, a } = viewed.item === null ? row : viewed;
  return (
    <BottomSheet open={open} label={t("versions.label")} dock onClose={onClose}>
      <p className="rq" lang={BODY_LANG}>
        {`${viewed.label} ${about?.title ?? (q || a)}`}
      </p>
      {item && (
        <VersionRows
          item={item}
          earlier={earlier}
          now={pick ?? { view: item.seq, base: item.compared_with }}
          stop={about?.stop ?? null}
          onPick={onPick}
        />
      )}
    </BottomSheet>
  );
}
