import { Drawer } from "@base-ui/react/drawer";
import { Trash, Undo2 } from "lucide-react";
import { useState } from "react";
import type { ScreenTerm } from "../../../../shared/model/requests";
import type { ScreenScope } from "../../../../shared/model/responses";
import { BottomSheet } from "./BottomSheet";
import { FailMark } from "./FailMark";
import { failureKind, GONE } from "./failureKind";
import { Markdown } from "./Markdown";
import { useFailMarks } from "./useFailMarks";
import { useTermWrites } from "./termWrites";
import { BODY_LANG } from "../../../../shared/body-lang";
import { LANG, useText } from "./text";

export interface OpenTerm {
  term: string;
  bodies: readonly ScreenTerm[];
}

interface Props {
  sessionId: string;
  scope: ScreenScope;
  target: OpenTerm | null;
  onClose: () => void;
}

type Op = "remove" | "restore";

// 失敗をボタンの名前にも足すのは、ボタンの aria-label が、中の FailMark の名前を読ませないため。
function TermBodyRow({
  term,
  removed,
  busy,
  failed,
  onToggle,
}: {
  term: ScreenTerm;
  removed: boolean;
  busy: boolean;
  failed: boolean;
  onToggle: (removing: boolean) => void;
}) {
  const t = useText();
  const name = removed ? t("termSheet.restore") : t("termSheet.remove");
  return (
    <li className={removed ? "gone" : undefined}>
      <Markdown source={term.body} />
      <div className="tfoot">
        <span className="trepo">{term.workspace}</span>
        <button
          type="button"
          className={removed ? "tbtn rst" : "tbtn"}
          lang={LANG}
          aria-label={failed ? t("termSheet.withFailure", { name }) : name}
          disabled={busy}
          onClick={() => {
            onToggle(!removed);
          }}
        >
          {removed ? (
            <Undo2 strokeWidth={1.8} aria-hidden="true" />
          ) : (
            <Trash strokeWidth={1.8} aria-hidden="true" />
          )}
          {failed && (
            <FailMark
              badge
              label={t(
                removed
                  ? "termSheet.restoreFailedMark"
                  : "termSheet.removeFailedMark",
              )}
            />
          )}
        </button>
      </div>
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

export function TermSheet({ sessionId, scope, target, onClose }: Props) {
  const t = useText();
  const writes = useTermWrites(sessionId, scope);
  const [gone, setGone] = useState<ReadonlySet<number>>(() => new Set());
  const [busy, setBusy] = useState<ReadonlySet<number>>(() => new Set());
  const [error, setError] = useState("");
  const failed = useFailMarks<number, Op>();
  // target が変わったときの state の戻しは、CommentTemplates.tsx と同じ理由で、描画の中で行う。
  const [shown, setShown] = useState(target);
  if (shown !== target) {
    setShown(target);
    setGone(new Set());
    setBusy(new Set());
    setError("");
    failed.reset();
  }

  const toggle = async (term: ScreenTerm, removing: boolean) => {
    setError("");
    flip(setGone, term.id, removing);
    flip(setBusy, term.id, true);
    const op: Op = removing ? "remove" : "restore";
    try {
      await writes[op].mutateAsync(term);
      failed.clear(term.id, op);
    } catch (e) {
      flip(setGone, term.id, !removing);
      const kind = failureKind(e, GONE.term);
      if (kind === "network") {
        failed.put(term.id, op);
      } else {
        failed.drop(term.id);
        setError(
          t(`termSheet.${removing ? "removeFailed" : "restoreFailed"}.${kind}`),
        );
      }
    } finally {
      flip(setBusy, term.id, false);
    }
  };

  return (
    <BottomSheet
      open={target !== null}
      label={t("termSheet.label")}
      onClose={onClose}
    >
      <Drawer.Title className="gterm" lang={BODY_LANG}>
        {target?.term}
      </Drawer.Title>
      <ul className="tbodies" lang={BODY_LANG}>
        {target?.bodies.map((term) => (
          <TermBodyRow
            key={term.id}
            term={term}
            removed={gone.has(term.id)}
            busy={busy.has(term.id)}
            failed={
              failed.marks.get(term.id) ===
              (gone.has(term.id) ? "restore" : "remove")
            }
            onToggle={(removing) => {
              void toggle(term, removing);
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
