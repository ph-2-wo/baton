import {
  CircleCheck,
  ClipboardList,
  Flag,
  ListX,
  RefreshCwOff,
  Replace,
  SignalHigh,
  SignalLow,
  SignalMedium,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Level } from "../../../../shared/model/limits";
import type { ScreenScope } from "../../../../shared/model/responses";
import { BODY_LANG } from "../../../../shared/body-lang";
import type { ScreenPayload } from "./api";
import { AppLink } from "./AppLink";
import { ExampleStar } from "./ExampleStar";
import type { Forecast, Row } from "./rows";
import { useText } from "./text";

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
  onDropGone: () => void;
}

export function ScreenHead({
  sessionId,
  tools,
  loaded,
}: {
  sessionId: string;
  tools?: ReactNode;
  loaded: HeadContent | undefined;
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
      {loaded && <RowHead sessionId={sessionId} loaded={loaded} />}
    </div>
  );
}

function RowHead({
  sessionId,
  loaded: { row, onDropGone, scope, data },
}: {
  sessionId: string;
  loaded: HeadContent;
}) {
  const t = useText();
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
        {row.replaces && (
          <span
            className="fc"
            role="img"
            aria-label={t("screenHead.replaces", { id: row.replaces })}
          >
            <Replace strokeWidth={1.8} aria-hidden="true" />
            <span className="id">{row.replaces}</span>
          </span>
        )}
        <ForecastMark forecast={row.forecast} />
        {row.item && (
          <ExampleStar
            key={row.id}
            sessionId={sessionId}
            scope={scope}
            kind={row.kind}
            seq={row.item.seq}
            chain={row.item.chain}
            examples={data.examples}
          />
        )}
      </div>
      <div className="title">
        <p className="q" lang={BODY_LANG}>
          {row.q}
        </p>
        <p className="a" lang={BODY_LANG}>
          {row.a}
        </p>
      </div>
    </>
  );
}
