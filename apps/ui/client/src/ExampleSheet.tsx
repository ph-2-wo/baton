import {
  CircleCheck,
  ClipboardList,
  Inbox,
  Star,
  StarOff,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import type { ExampleKind } from "../../../../shared/model/actions";
import { EXAMPLE_LIMITS } from "../../../../shared/model/limits";
import type {
  ScreenExample,
  ScreenScope,
} from "../../../../shared/model/responses";
import { BODY_LANG } from "../../../../shared/body-lang";
import { sessionBase } from "./api";
import { exampleItemKind } from "./ExampleStar";
import { BottomSheet } from "./BottomSheet";
import { FailMark } from "./FailMark";
import { seqLabel, type Tab } from "./rows";
import { LANG, useText } from "./text";
import { useExampleToggle, type Op } from "./useExampleToggle";
import { rowKey, useListedExamples } from "./useListedExamples";

const KIND_ICON: Record<ExampleKind, LucideIcon> = {
  action: CircleCheck,
  work: Inbox,
  report: ClipboardList,
};

const KIND_LABEL = {
  action: "tabBar.actions",
  work: "tabBar.requests",
  report: "screenHead.report",
} as const satisfies Record<ExampleKind, string>;

// kind を毎回入れるのは、rows.ts の urlRowId が、seq の重なる action と request を kind で見分けるため。
export function examplePlace(x: ScreenExample): { tab: Tab; path: string } {
  const kind = exampleItemKind(x);
  const tab: Tab = x.kind === "work" ? "R" : "A";
  const params = new URLSearchParams({ scope: "all" });
  if (tab === "R") {
    params.set("tab", "requests");
  }
  params.set("at", seqLabel(x.seq));
  params.set("kind", kind);
  params.set("version", seqLabel(x.seq));
  return {
    tab,
    path: `${sessionBase(x.session_id)}?${params}`,
  };
}

export function ExamplesEntry({
  className,
  onPress,
}: {
  className?: string;
  onPress: () => void;
}) {
  const t = useText();
  return (
    <button
      type="button"
      className={className}
      aria-label={t("examplesSheet.open")}
      title={t("examplesSheet.open")}
      onClick={onPress}
    >
      <Star strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}

// 失敗をボタンの名前にも足すのは、ボタンの aria-label が、中の FailMark の名前を読ませないため。
function ExampleRow({
  example,
  removed,
  busy,
  failed,
  onPick,
  onToggle,
}: {
  example: ScreenExample;
  removed: boolean;
  busy: boolean;
  failed: boolean;
  onPick: () => void;
  onToggle: () => void;
}) {
  const t = useText();
  const Icon = KIND_ICON[example.kind];
  const name = removed ? t("examplesSheet.restore") : t("examplesSheet.remove");
  return (
    <li className={removed ? "gone" : undefined}>
      <button type="button" className="xgo" onClick={onPick}>
        <Icon
          className="xkind"
          strokeWidth={1.8}
          role="img"
          lang={LANG}
          aria-label={t(KIND_LABEL[example.kind])}
        />
        <span className="xcol">
          <span className="xline">
            <span className="id">{seqLabel(example.seq)}</span>
            <span className="xtitle" lang={BODY_LANG}>
              {example.title}
            </span>
          </span>
          <span className="trepo">{example.workspace}</span>
        </span>
      </button>
      <button
        type="button"
        className={removed ? "tbtn rst" : "tbtn"}
        lang={LANG}
        aria-label={failed ? t("examplesSheet.withFailure", { name }) : name}
        disabled={busy}
        onClick={onToggle}
      >
        {removed ? (
          <Undo2 strokeWidth={1.8} aria-hidden="true" />
        ) : (
          <StarOff strokeWidth={1.8} aria-hidden="true" />
        )}
        {failed && (
          <FailMark
            badge
            label={t(
              removed
                ? "examplesSheet.restoreFailedMark"
                : "examplesSheet.removeFailedMark",
            )}
          />
        )}
      </button>
    </li>
  );
}

interface Props {
  sessionId: string;
  scope: ScreenScope;
  open: boolean;
  examples: readonly ScreenExample[];
  onPick: (example: ScreenExample) => void;
  onClose: () => void;
}

export function ExampleSheet(props: Props) {
  const { open, examples, onPick, onClose } = props;
  const t = useText();
  const { rows, update } = useListedExamples(open, examples);
  const { toggle, error, failed } = useExampleToggle(props, update);
  return (
    <BottomSheet
      open={open}
      label={t("examplesSheet.label")}
      dock
      onClose={onClose}
    >
      <p className="xcount">
        <Star strokeWidth={1.8} aria-hidden="true" />
        {examples.length}/{EXAMPLE_LIMITS.marked}
      </p>
      {rows?.length === 0 && (
        <Star
          className="empty"
          strokeWidth={1.8}
          role="img"
          lang={LANG}
          aria-label={t("examplesSheet.empty")}
        />
      )}
      <ul className="xlist">
        {rows?.map((row) => {
          const { example, removed, sending } = row;
          const key = rowKey(example);
          const op: Op = removed ? "restore" : "remove";
          return (
            <ExampleRow
              key={key}
              example={example}
              removed={removed}
              busy={sending}
              failed={failed.get(key) === op}
              onPick={() => {
                onPick(example);
              }}
              onToggle={() => {
                void toggle(row, op);
              }}
            />
          );
        })}
      </ul>
      <p className="err" hidden={!error}>
        {error}
      </p>
    </BottomSheet>
  );
}
