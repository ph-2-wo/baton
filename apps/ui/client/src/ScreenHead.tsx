import {
  CircleCheck,
  ClipboardList,
  Flag,
  GitCompare,
  ListX,
  RefreshCwOff,
  SignalHigh,
  SignalLow,
  SignalMedium,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Level } from "../../../../shared/model/limits";
import type { ScreenScope } from "../../../../shared/model/responses";
import type { ScreenPayload } from "./api";
import { AppLink } from "./AppLink";
import { Spinner } from "./CardShell";
import { ComparedText } from "./ComparedText";
import { ExampleStar } from "./ExampleStar";
import { seqLabel, type Forecast, type Row } from "./rows";
import { useText } from "./text";
import type { Earlier } from "./useViewedRow";
import { comparedVersion } from "./viewedRow";

const SIGNAL: Record<Level, LucideIcon> = {
  high: SignalHigh,
  mid: SignalMedium,
  low: SignalLow,
};

function ForecastMark({ forecast }: { forecast: Forecast }) {
  const t = useText();
  if (forecast === null) {
    return null;
  }
  if (forecast.kind === "report") {
    return (
      <ClipboardList
        strokeWidth={1.8}
        role="img"
        aria-label={t("screenHead.report")}
      />
    );
  }
  const Ok = SIGNAL[forecast.ok];
  const Need = SIGNAL[forecast.need];
  return (
    <>
      <span
        className="fc"
        role="img"
        aria-label={t(`screenHead.ok.${forecast.ok}`)}
      >
        <CircleCheck strokeWidth={1.8} aria-hidden="true" />
        <Ok strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span
        className="fc"
        role="img"
        aria-label={t(`screenHead.need.${forecast.need}`)}
      >
        <Flag strokeWidth={1.8} aria-hidden="true" />
        <Need strokeWidth={1.8} aria-hidden="true" />
      </span>
    </>
  );
}

export interface HeadContent {
  data: Pick<ScreenPayload, "workspace" | "agent" | "place" | "examples">;
  scope: ScreenScope;
  error: Error | null;
  row: Row;
  earlier: Earlier;
  onDropGone: () => void;
}

export function ScreenHead({
  sessionId,
  tools,
  loaded,
  onExampleLimit,
}: {
  sessionId: string;
  tools?: ReactNode;
  loaded: HeadContent | undefined;
  onExampleLimit: () => void;
}) {
  const t = useText();
  const id = sessionId.slice(-4);
  return (
    <div className="head">
      <div className="where">
        <span>{loaded ? `${loaded.data.workspace} · ${id}` : id}</span>
        {loaded?.error && (
          <RefreshCwOff
            className="stale"
            role="img"
            aria-label={t("screenHead.refreshFailed")}
          />
        )}
        {tools}
        {loaded && (
          <AppLink
            sessionId={sessionId}
            agent={loaded.data.agent}
            place={loaded.data.place}
          />
        )}
      </div>
      {loaded && (
        <RowHead
          sessionId={sessionId}
          loaded={loaded}
          onExampleLimit={onExampleLimit}
        />
      )}
    </div>
  );
}

function ComparedVersionMark({
  seq,
  loaded,
  failed,
}: {
  seq: number;
  loaded: boolean;
  failed: boolean;
}) {
  const t = useText();
  return (
    <>
      <span
        className="fc"
        role="img"
        aria-label={t("screenHead.comparedWith", { id: seqLabel(seq) })}
      >
        <GitCompare strokeWidth={1.8} aria-hidden="true" />
        <span className="id">{seqLabel(seq)}</span>
      </span>
      {!loaded &&
        (failed ? (
          <RefreshCwOff
            className="stale"
            strokeWidth={1.8}
            role="img"
            aria-label={t("screenHead.comparedFailed")}
          />
        ) : (
          <Spinner />
        ))}
    </>
  );
}

function RowHead({
  sessionId,
  loaded: { row, earlier, onDropGone, scope, data },
  onExampleLimit,
}: {
  sessionId: string;
  loaded: HeadContent;
  onExampleLimit: () => void;
}) {
  const t = useText();
  const comparedWith = row.item?.compared_with ?? null;
  const base = row.item
    ? comparedVersion(row.item, earlier.versions)
    : undefined;
  return (
    <>
      <div className="meta">
        <span className="id">{row.label}</span>
        {row.gone && (
          <button
            type="button"
            className="gone"
            aria-label={t("screenHead.gone")}
            onClick={onDropGone}
          >
            <ListX strokeWidth={1.8} aria-hidden="true" />
          </button>
        )}
        {comparedWith !== null && (
          <ComparedVersionMark
            seq={comparedWith}
            loaded={base !== undefined}
            failed={earlier.error !== null}
          />
        )}
        <ForecastMark forecast={row.forecast} />
        {row.item && (
          <ExampleStar
            key={`${sessionId}/${row.id}`}
            sessionId={sessionId}
            scope={scope}
            kind={row.kind}
            seq={row.item.seq}
            chain={row.item.chain}
            examples={data.examples}
            onLimit={onExampleLimit}
          />
        )}
      </div>
      <div className="title">
        <ComparedText
          tag="p"
          key={`q${row.label}`}
          className="q"
          now={row.q}
          before={base && (base.question ?? "")}
        />
        <ComparedText
          tag="p"
          key={`a${row.label}`}
          className="a"
          now={row.a}
          before={base?.title}
        />
      </div>
    </>
  );
}
