import {
  CircleCheck,
  ClipboardList,
  Inbox,
  Star,
  StarOff,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import type { ExampleKind } from "../../../../shared/model/actions";
import { EXAMPLE_LIMITS } from "../../../../shared/model/limits";
import type {
  ScreenExample,
  ScreenScope,
} from "../../../../shared/model/responses";
import { BODY_LANG } from "../../../../shared/body-lang";
import { SendError, sessionBase } from "./api";
import { exampleItemKind } from "./ExampleStar";
import { BottomSheet } from "./BottomSheet";
import { isExampleGone, useExampleWrites } from "./exampleWrites";
import { FailMark } from "./FailMark";
import { failureKind, logUnexpected } from "./failureKind";
import { itemRowId, seqLabel, type Tab } from "./rows";
import { LANG, useText } from "./text";
import { useFailMarks } from "./useFailMarks";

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
export function examplePlace(x: ScreenExample): {
  tab: Tab;
  id: string;
  path: string;
} {
  const kind = exampleItemKind(x);
  const tab: Tab = x.kind === "work" ? "R" : "A";
  const params = new URLSearchParams({ scope: "all" });
  if (tab === "R") {
    params.set("tab", "requests");
  }
  params.set("at", seqLabel(x.seq));
  params.set("kind", kind);
  return {
    tab,
    id: itemRowId(kind, x.seq),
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

type Op = "remove" | "restore";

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
  onToggle: (removing: boolean) => void;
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
        onClick={() => {
          onToggle(!removed);
        }}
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

const flip = (
  set: (f: (s: ReadonlySet<number>) => ReadonlySet<number>) => void,
  id: number,
  on: boolean,
) => {
  set((s) => {
    const next = new Set(s);
    if (on) {
      next.add(id);
    } else {
      next.delete(id);
    }
    return next;
  });
};

interface Props {
  sessionId: string;
  scope: ScreenScope;
  open: boolean;
  examples: readonly ScreenExample[];
  onPick: (example: ScreenExample) => void;
  onClose: () => void;
}

// eslint-disable-next-line max-lines-per-function -- 開いたときの写し・外した行・失敗の印の state と、行を並べる JSX で、分けると props の入れ物しか作れない
export function ExampleSheet({
  sessionId,
  scope,
  open,
  examples,
  onPick,
  onClose,
}: Props) {
  const t = useText();
  const writes = useExampleWrites(sessionId, scope);
  const [rows, setRows] = useState<readonly ScreenExample[] | null>(null);
  const [current, setCurrent] = useState<ReadonlyMap<number, ScreenExample>>(
    () => new Map(),
  );
  const [gone, setGone] = useState<ReadonlySet<number>>(() => new Set());
  const [busy, setBusy] = useState<ReadonlySet<number>>(() => new Set());
  const [error, setError] = useState("");
  const failed = useFailMarks<number, Op>();
  if (open && rows === null) {
    setRows(examples);
  }
  if (!open && rows !== null) {
    setRows(null);
    setCurrent(new Map());
    setGone(new Set());
    setBusy(new Set());
    setError("");
    failed.reset();
  }

  const toggle = async (row: ScreenExample, removing: boolean) => {
    const now = current.get(row.id) ?? row;
    setError("");
    flip(setGone, row.id, removing);
    flip(setBusy, row.id, true);
    const op: Op = removing ? "remove" : "restore";
    try {
      if (removing) {
        await writes.remove.mutateAsync(now);
      } else {
        const back = await writes.restore.mutateAsync(now);
        setCurrent((m) => new Map(m).set(row.id, back));
      }
      failed.clear(row.id, op);
    } catch (e) {
      logUnexpected(e);
      if (removing && isExampleGone(e)) {
        return;
      }
      flip(setGone, row.id, !removing);
      if (failureKind(e) === "network") {
        failed.put(row.id, op);
        return;
      }
      failed.drop(row.id);
      setError(
        e instanceof SendError && e.code === "too_many_examples"
          ? t("examplesSheet.tooMany", { n: EXAMPLE_LIMITS.marked })
          : t(`examplesSheet.${op}Failed`),
      );
    } finally {
      flip(setBusy, row.id, false);
    }
  };

  return (
    <BottomSheet
      open={open}
      label={t("examplesSheet.label")}
      dock
      onClose={onClose}
    >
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
        {rows?.map((row) => (
          <ExampleRow
            key={row.id}
            example={current.get(row.id) ?? row}
            removed={gone.has(row.id)}
            busy={busy.has(row.id)}
            failed={
              failed.marks.get(row.id) ===
              (gone.has(row.id) ? "restore" : "remove")
            }
            onPick={() => {
              onPick(current.get(row.id) ?? row);
            }}
            onToggle={(removing) => {
              void toggle(row, removing);
            }}
          />
        ))}
      </ul>
      <p className="err" hidden={!error}>
        {error}
      </p>
    </BottomSheet>
  );
}
