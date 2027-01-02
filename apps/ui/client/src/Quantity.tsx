import {
  CircleCheck,
  CircleQuestionMark,
  Star,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { Part } from "../../../../shared/model/card";
import type { Tone } from "../../../../shared/tone";
import { barScale, formatTick, formatValue } from "./barScale";
import { LANG, useText } from "./text";

const TONE_ICON: Record<Tone, LucideIcon> = {
  problem: TriangleAlert,
  key: Star,
  ok: CircleCheck,
  unknown: CircleQuestionMark,
};

export function ToneMark({ tone }: { tone: Tone }) {
  const t = useText();
  const Icon = TONE_ICON[tone];
  return (
    <span
      className={`tmark t-${tone}`}
      role="img"
      lang={LANG}
      aria-label={t(`tone.${tone}`)}
    >
      <Icon strokeWidth={1.8} aria-hidden="true" />
    </span>
  );
}

const markStyle = (ratio: number, left: string) =>
  ratio > 0.5
    ? { left, maxWidth: left, transform: "translateX(-100%)" }
    : { left, maxWidth: `calc(100% - ${left})` };

type Quantity = Extract<Part, { part: "quantity" }>;

export function QuantityBars({ q }: { q: Quantity }) {
  const t = useText();
  const marks = q.marks ?? [];
  const { top, ticks } = barScale([
    ...q.items.map((i) => i.value),
    ...marks.map((m) => m.value),
  ]);
  const x = (v: number) => `calc(${v / top} * 100%)`;
  const unit = q.unit === undefined ? "" : ` ${q.unit}`;
  const aria = q.items
    .map((i): string => {
      const args = {
        label: i.label,
        value: formatValue(i.value),
        unit: q.unit ?? "",
      };
      return i.tone
        ? t("quantity.itemTone", { ...args, tone: t(`tone.${i.tone}`) })
        : t("quantity.item", args);
    })
    .concat(
      marks.map((m): string =>
        t("quantity.line", {
          label: m.label,
          value: formatValue(m.value),
          unit: q.unit ?? "",
        }),
      ),
    )
    .join(t("quantity.separator"));
  return (
    <div className="qb" role="img" aria-label={aria}>
      {marks.length > 0 && (
        <div className="qmarks">
          {marks.map((m, i) => (
            // eslint-disable-next-line @eslint-react/no-array-index-key -- 項目と線は部品の中身の並びで、バージョンの中で後から変わらない。
            <div key={i} className="qmarkrow">
              <span style={markStyle(m.value / top, x(m.value))}>
                {m.label} {formatValue(m.value)}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="qrows">
        {marks.map((m, i) => (
          // eslint-disable-next-line @eslint-react/no-array-index-key -- 項目と線は部品の中身の並びで、バージョンの中で後から変わらない。
          <span key={i} className="qmark" style={{ left: x(m.value) }} />
        ))}
        {q.items.map((it, i) => (
          // eslint-disable-next-line @eslint-react/no-array-index-key -- 項目と線は部品の中身の並びで、バージョンの中で後から変わらない。
          <div key={i} className="qrow">
            <div className="qlab">
              {it.tone && <ToneMark tone={it.tone} />}
              <span className="l">{it.label}</span>
              <b className="v">
                {formatValue(it.value)}
                {i === 0 && unit}
              </b>
            </div>
            <div className={`qbar${it.tone ? ` t-${it.tone}` : ""}`}>
              <i style={{ width: x(it.value) }} />
            </div>
          </div>
        ))}
      </div>
      <div className="qaxis">
        {ticks.map((v) => (
          <span key={v} style={{ left: x(v) }}>
            {formatTick(v)}
          </span>
        ))}
      </div>
    </div>
  );
}
