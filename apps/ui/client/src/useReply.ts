import { useCallback, useState } from "react";
import type { ScreenPayload } from "./api";
import type { CommentTarget } from "./CommentSheet";
import type { CommentOpener } from "./RowView";
import type { Row } from "./rows";

export function useReply() {
  const [reply, setReply] = useState<CommentTarget | null>(null);
  const [draft, setDraft] = useState("");
  const openComment: CommentOpener = useCallback(
    (row: Row, cardId: number | null) => {
      if (row.kind === "empty") {
        return;
      }
      const label =
        cardId === null ? row.q || row.a : (row.cards[cardId] ?? "");
      setDraft("");
      setReply({
        ref: { kind: row.kind, seq: row.item.seq },
        cardId,
        title: `${row.label} ${label}`,
        cards: row.cards,
      });
    },
    [],
  );
  return { reply, setReply, draft, setDraft, openComment };
}

export function replyItemOf(data: ScreenPayload, reply: CommentTarget | null) {
  if (reply?.ref.kind === "action") {
    return data.actions.find((a) => a.seq === reply.ref.seq);
  }
  return reply ? data.requests.find((q) => q.seq === reply.ref.seq) : undefined;
}
