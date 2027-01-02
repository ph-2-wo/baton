import { CircleX, TriangleAlert } from "lucide-react";
import type { RefObject } from "react";
import { useText } from "./text";

interface Props {
  draft: string;
  setDraft: (s: string) => void;
  boxRef: RefObject<HTMLTextAreaElement | null>;
  onRememberCaret: () => void;
  onSubmit: () => void;
  over: boolean;
}

export function CommentBox({
  draft,
  setDraft,
  boxRef,
  onRememberCaret,
  onSubmit,
  over,
}: Props) {
  const t = useText();
  return (
    <div className={over ? "cwrap over" : "cwrap"}>
      <textarea
        ref={boxRef}
        autoFocus
        className="cbox"
        aria-invalid={over || undefined}
        rows={2}
        aria-label={t("commentBox.label")}
        value={draft}
        onFocus={onRememberCaret}
        onChange={(e) => {
          setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          if (
            e.key !== "Enter" ||
            !(e.metaKey || e.ctrlKey) ||
            e.nativeEvent.isComposing
          ) {
            return;
          }
          e.preventDefault();
          if (!e.repeat) {
            onSubmit();
          }
        }}
      />
      <button
        type="button"
        className="cclear"
        hidden={draft === ""}
        aria-label={t("commentBox.clear")}
        onClick={() => {
          setDraft("");
          boxRef.current?.focus();
        }}
      >
        <CircleX strokeWidth={1.8} aria-hidden="true" />
      </button>
      {over && (
        <TriangleAlert
          className="warn"
          role="img"
          aria-label={t("commentBox.over")}
        />
      )}
    </div>
  );
}
