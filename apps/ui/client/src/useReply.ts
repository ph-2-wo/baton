import { useCallback, useState } from "react";
import type { CommentTarget } from "./CommentSheet";
import type { CommentOpener } from "./RowView";
import type { Row, Tab } from "./rows";

const draftKey = ({ ref, cardId }: CommentTarget) =>
  `${ref.kind}:${ref.seq}:${cardId ?? "null"}`;

function targetOf(row: Row, cardId: number | null): CommentTarget | null {
  if (row.kind === "empty") {
    return null;
  }
  const label = cardId === null ? row.q || row.a : (row.cards[cardId] ?? "");
  return {
    ref: { kind: row.kind, seq: row.item.seq },
    cardId,
    title: `${row.label} ${label}`,
    cards: row.cards,
  };
}

const isAbout = (reply: CommentTarget, row: Row) =>
  row.kind !== "empty" &&
  reply.ref.kind === row.kind &&
  reply.ref.seq === row.item.seq;

export function useReply(row: Row, wide: boolean) {
  const [reply, setReply] = useState<CommentTarget | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  if (wide && reply !== null && !isAbout(reply, row)) {
    setReply(targetOf(row, null));
  }
  const write = useCallback((target: CommentTarget, text: string) => {
    setDrafts((d) => ({ ...d, [draftKey(target)]: text }));
  }, []);
  const openComment: CommentOpener = useCallback(
    (from: Row, cardId: number | null) => {
      const target = targetOf(from, cardId);
      if (!target) {
        return;
      }
      if (!wide) {
        write(target, "");
      }
      setReply(target);
    },
    [wide, write],
  );
  return {
    reply,
    setReply,
    draft: reply ? (drafts[draftKey(reply)] ?? "") : "",
    setDraft: (text: string) => {
      if (reply) {
        write(reply, text);
      }
    },
    forgetDraft: (target: CommentTarget) => {
      write(target, "");
    },
    openComment,
  };
}

// lanes から引くのは、画面に残した行（Row の gone）の item も、コメントの宛先にするため。
export function replyItemOf(
  lanes: Record<Tab, readonly Row[]>,
  reply: CommentTarget | null,
) {
  const row =
    reply === null
      ? undefined
      : [...lanes.A, ...lanes.R].find((r) => isAbout(reply, r));
  return row?.kind === "empty" ? undefined : row?.item;
}
