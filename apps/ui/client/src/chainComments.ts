import type { CardSummary, Comment } from "../../../../shared/model/actions";
import type {
  ScreenAction,
  ScreenRequest,
} from "../../../../shared/model/responses";

type Item = ScreenAction | ScreenRequest;

export type CommentsUpdate = (comments: Comment[]) => Comment[];

// seq のバージョンに書いた Comment と、それより前のバージョンで、hasCard が true を返すカードに書いた Comment を返す。
export const commentsAt = (
  comments: readonly Comment[],
  seq: number,
  hasCard: (cardId: number) => boolean,
): Comment[] =>
  comments.filter(
    (c) =>
      c.seq === seq ||
      (c.seq < seq && c.card_id !== null && hasCard(c.card_id)),
  );

const hasCardIn = (cards: readonly CardSummary[]) => (cardId: number) =>
  cards.some((c) => c.card_id === cardId);

export const itemComments = (item: Item): Comment[] =>
  commentsAt(item.chain_comments, item.seq, hasCardIn(item.cards));

export const chainComments = (items: readonly Item[], seq: number): Comment[] =>
  items.filter((i) => i.chain.includes(seq)).flatMap((i) => i.chain_comments);

// seq のバージョンに書いた Comment は、それより後のバージョンの item の chain_comments にも入る。
export const withComments = <T extends Item>(
  item: T,
  seq: number,
  f: CommentsUpdate,
): T =>
  item.chain.includes(seq)
    ? { ...item, chain_comments: f(item.chain_comments) }
    : item;

// comment_id が負の Comment は送信中で、いつも後ろに並ぶ。
// 削除の応答を待つあいだの refetch が c を返していれば、もう comments にある。
export function restoreComment(comments: Comment[], c: Comment): Comment[] {
  if (comments.some((x) => x.comment_id === c.comment_id)) {
    return comments;
  }
  const at = comments.findIndex(
    (x) => x.comment_id < 0 || x.comment_id > c.comment_id,
  );
  return at === -1
    ? [...comments, c]
    : [...comments.slice(0, at), c, ...comments.slice(at)];
}
