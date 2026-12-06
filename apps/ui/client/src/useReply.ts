import { useCallback } from "react";
import type { CommentTarget } from "./CommentSheet";
import { useKeyedState } from "./keyedState";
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

interface Replying {
  reply: CommentTarget | null;
  drafts: Record<string, string>;
}

function useReplyState(key: string | null) {
  const [held, update] = useKeyedState<Replying>(
    key === null ? null : { key, init: () => ({ reply: null, drafts: {} }) },
  );
  const setReply = useCallback(
    (r: CommentTarget | null) => {
      update((h) => ({ ...h, reply: r }));
    },
    [update],
  );
  const write = useCallback(
    (target: CommentTarget, text: string) => {
      update((h) => ({
        ...h,
        drafts: { ...h.drafts, [draftKey(target)]: text },
      }));
    },
    [update],
  );
  return {
    reply: held?.reply ?? null,
    drafts: held?.drafts ?? {},
    setReply,
    write,
  };
}

export function useReply(at: { key: string; row: Row } | null, wide: boolean) {
  const { reply, drafts, setReply, write } = useReplyState(at?.key ?? null);
  if (at && wide && reply !== null && !isAbout(reply, at.row)) {
    setReply(targetOf(at.row, null));
  }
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
    [wide, write, setReply],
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
