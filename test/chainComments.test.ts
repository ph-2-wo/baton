import { describe, expect, it } from "vitest";
import {
  commentsAt,
  restoreComment,
  withComments,
} from "../apps/ui/client/src/chainComments";
import type { Comment } from "../shared/model/actions";
import type { ScreenAction } from "../shared/model/responses";

const comment = (
  commentId: number,
  seq: number,
  cardId: number | null = null,
): Comment => ({
  comment_id: commentId,
  seq,
  card_id: cardId,
  text: `c${commentId}`,
  created_at: "2026-11-02T09:00:00.000Z",
  updated_at: null,
});

const ids = (comments: Comment[]) => comments.map((c) => c.comment_id);

describe("commentsAt", () => {
  const comments = [
    comment(1, 1),
    comment(2, 1, 10),
    comment(3, 1, 11),
    comment(4, 3, 10),
    comment(5, 3),
  ];
  const at = (seq: number, cards: number[]) =>
    ids(commentsAt(comments, seq, (id) => cards.includes(id)));

  it("gives a version its own comments and the earlier ones on the cards it still has", () => {
    expect(at(3, [10, 12])).toEqual([2, 4, 5]);
  });

  it("does not give an earlier version the comments written on a later one, even on the same card", () => {
    expect(at(1, [10, 11])).toEqual([1, 2, 3]);
  });
});

describe("withComments", () => {
  const item = {
    chain: [1, 3],
    chain_comments: [comment(1, 1)],
  } as unknown as ScreenAction;
  const add = (cs: Comment[]) => [...cs, comment(2, 1)];

  it("changes the comments of an item that has the version, and no other item", () => {
    expect(ids(withComments(item, 1, add).chain_comments)).toEqual([1, 2]);
    expect(ids(withComments(item, 2, add).chain_comments)).toEqual([1]);
  });
});

describe("restoreComment", () => {
  it("puts a comment back in the order of its number, before the ones still being sent", () => {
    const back = (...left: number[]) =>
      ids(
        restoreComment(
          left.map((id) => comment(id, 1)),
          comment(2, 1),
        ),
      );
    expect(back(1, 3)).toEqual([1, 2, 3]);
    expect(back(1, -1)).toEqual([1, 2, -1]);
    expect(back()).toEqual([2]);
  });

  it("does not add a comment that is already there", () => {
    expect(
      ids(restoreComment([comment(1, 1), comment(2, 1)], comment(2, 1))),
    ).toEqual([1, 2]);
  });
});
