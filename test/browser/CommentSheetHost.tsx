// draft と open は、apps/ui/client/src/useReply.ts の useReply の draft と reply を変えたら一緒に変える。
import { useState } from "react";
import {
  CommentSheet,
  type CommentTarget,
} from "../../apps/ui/client/src/CommentSheet";
import { useScreen } from "../../apps/ui/client/src/queries";

const defaultTarget: CommentTarget = {
  ref: { kind: "action", seq: 9 },
  cardId: null,
  title: "A9 Action 9",
  cards: {},
};

export function CommentSheetHost({
  target = defaultTarget,
}: {
  target?: CommentTarget;
}) {
  const { data } = useScreen("s1", "open");
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(true);
  if (!data) {
    return null;
  }
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
      >
        開く
      </button>
      <CommentSheet
        sessionId="s1"
        scope="open"
        target={open ? target : null}
        comments={
          (target.ref.kind === "action" ? data.actions : data.requests).find(
            (x) => x.seq === target.ref.seq,
          )?.chain_comments ?? []
        }
        templates={data.comment_templates}
        draft={draft}
        setDraft={setDraft}
        forgetDraft={() => {
          setDraft("");
        }}
        onClose={() => {
          setOpen(false);
        }}
      />
    </>
  );
}
