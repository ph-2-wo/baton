import {
  ChartNoAxesColumn,
  FileDiff,
  FileText,
  Image as ImageIcon,
  Map as MapIcon,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { useMemo } from "react";
import type { CardContent, Part } from "../../../../shared/model/card";
import { itemAt } from "../../../../shared/diff";
import { GoneButton, Pressable, WithPreviousButton } from "./Changed";
import { DiffView } from "./Diff";
import { useTermPlan } from "./Glossary";
import { Images } from "./Images";
import { compareParts, type PartChange } from "./partChanges";
import { MapView } from "./Map";
import { Markdown } from "./Markdown";
import { Mermaid } from "./Mermaid";
import { QuantityBars } from "./Quantity";
import { useText } from "./text";

function PartBody({
  p,
  marks,
  before,
}: {
  p: Part;
  marks: readonly string[];
  before?: string | undefined;
}) {
  switch (p.part) {
    case "text":
      return <Markdown source={p.body} marks={marks} before={before} />;
    case "mermaid":
      return <Mermaid code={p.body} />;
    case "diff":
      return <DiffView p={p} />;
    case "image":
      return <Images images={p.images} />;
    case "quantity":
      return <QuantityBars q={p} />;
    case "map":
      return <MapView p={p} />;
  }
}

function PartView({
  p,
  marks,
  change,
}: {
  p: Part;
  marks: readonly string[];
  change?: PartChange | undefined;
}) {
  const t = useText();
  const view = (
    <PartBody
      p={p}
      marks={marks}
      before={change?.kind === "text" ? change.before : undefined}
    />
  );
  if (change?.kind === "added") {
    return <div className="xb">{view}</div>;
  }
  if (change?.kind === "changed") {
    const label = t("cardParts.previousPart");
    const panel = <PartBody p={change.before} marks={[]} />;
    if (p.part === "image" || p.part === "mermaid") {
      return (
        <WithPreviousButton label={label} panel={panel}>
          {view}
        </WithPreviousButton>
      );
    }
    return (
      <Pressable
        tag="div"
        props={{}}
        inside={false}
        label={label}
        panel={panel}
      >
        {view}
      </Pressable>
    );
  }
  return view;
}

const PART_ICON: Record<Part["part"], LucideIcon> = {
  text: FileText,
  mermaid: Workflow,
  diff: FileDiff,
  image: ImageIcon,
  quantity: ChartNoAxesColumn,
  map: MapIcon,
};

function GonePart({ part }: { part: Part }) {
  const Icon = PART_ICON[part.part];
  const t = useText();
  return (
    <GoneButton
      label={t("cardParts.partRemoved", {
        part: t(`cardParts.partName.${part.part}`),
      })}
      panel={<PartBody p={part} marks={[]} />}
    >
      <Icon strokeWidth={1.6} aria-hidden="true" />
    </GoneButton>
  );
}

export function Content({
  c,
  before,
}: {
  c: CardContent;
  before?: CardContent | undefined;
}) {
  const sources = useMemo(
    () => c.parts.map((p) => (p.part === "text" ? p.body : null)),
    [c],
  );
  const plan = useTermPlan(sources);
  const items = useMemo(
    () => (before === undefined ? null : compareParts(c.parts, before.parts)),
    [c, before],
  );
  // Part には id が無いので、c.parts の添字で Part を指す。
  // c も before も後から変わらないので、添字は同じ Part を指し続ける。
  if (items === null) {
    return c.parts.map((p, i) => (
      // eslint-disable-next-line @eslint-react/no-array-index-key -- 上の理由で、添字を key にする。
      <PartView key={i} p={p} marks={itemAt(plan, i)} />
    ));
  }
  return items.map((it, k) =>
    it.kind === "gone" ? (
      // eslint-disable-next-line @eslint-react/no-array-index-key -- 上の理由で、外した部品は並びの位置を key にする。
      <GonePart key={`gone-${k}`} part={it.part} />
    ) : (
      <PartView
        key={it.index}
        p={itemAt(c.parts, it.index)}
        marks={itemAt(plan, it.index)}
        change={it.change}
      />
    ),
  );
}
