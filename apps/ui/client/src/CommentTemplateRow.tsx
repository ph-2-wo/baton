import { Pencil } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import type { CommentTemplate } from "../../../../shared/model/responses";
import { FailMark } from "./FailMark";
import type { TemplateFailure } from "./CommentTemplates";
import { useText } from "./text";

const tplClass = (selected: boolean, failed: boolean) =>
  ["tpl", selected && "ed", failed && "failed"].filter(Boolean).join(" ");

interface RowProps {
  templates: CommentTemplate[];
  editing: boolean;
  selected: number | null;
  failed: ReadonlyMap<number, TemplateFailure>;
  // busy の間は編集の切り替えと定型文の選びを止める。
  // 失敗で入力欄に戻す本文が、切り替えた後の入力欄に入らないように。
  busy: boolean;
  onPress: (tpl: CommentTemplate) => void;
  onToggle: () => void;
}

export function TemplateRow({
  templates,
  editing,
  selected,
  failed,
  busy,
  onPress,
  onToggle,
}: RowProps) {
  const t = useText();
  const rowRef = useRef<HTMLDivElement>(null);
  const countRef = useRef(templates.length);
  useLayoutEffect(() => {
    if (templates.length > countRef.current && rowRef.current) {
      rowRef.current.scrollLeft = rowRef.current.scrollWidth;
    }
    countRef.current = templates.length;
  }, [templates.length]);
  // !editing を外すと、editing のまま templates を全部消したとき、onToggle のボタンも描かれず、editing を false に戻せなくなる。
  if (templates.length === 0 && !editing) {
    return null;
  }
  return (
    <div className={editing ? "tpls editing" : "tpls"}>
      <div className="trow" ref={rowRef}>
        {templates.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            className={tplClass(selected === tpl.id, failed.has(tpl.id))}
            aria-pressed={editing ? selected === tpl.id : undefined}
            disabled={editing && busy}
            onClick={() => {
              onPress(tpl);
            }}
          >
            <span className="tbody">{tpl.body}</span>
            {failed.has(tpl.id) && (
              <FailMark
                label={
                  failed.get(tpl.id) === "save"
                    ? t("commentTemplateRow.saveFailed")
                    : t("commentTemplateRow.removeFailed")
                }
              />
            )}
          </button>
        ))}
      </div>
      <button
        type="button"
        className={editing ? "ib on" : "ib"}
        aria-label={t("commentTemplateRow.edit")}
        aria-pressed={editing}
        disabled={busy}
        onClick={onToggle}
      >
        <Pencil strokeWidth={1.8} aria-hidden="true" />
      </button>
    </div>
  );
}
