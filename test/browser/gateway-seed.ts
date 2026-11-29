// ScreenAction・ScreenRequest・CardHistory の値を組み立てるだけで、shared/store が計算する changed などは計算しない。
import type { Comment } from "../../shared/model/actions";
import {
  cardLabel,
  type CardContent,
  type Part,
} from "../../shared/model/card";
import type { ScreenTerm } from "../../shared/model/requests";
import type {
  CardHistory,
  RemovedCardRef,
  ScreenAction,
  ScreenHistory,
  ScreenRequest,
} from "../../shared/model/responses";
import type { SessionSummary } from "../../shared/store/sessions";
import type { ItemKind } from "../../apps/ui/client/src/api";

// bodyOf が kind と seq ごとに違う文を返すのは、その ScreenAction か ScreenRequest を DOM から getByText で探すため。
export const bodyOf = (kind: ItemKind, seq: number) =>
  `${kind === "action" ? "A" : "R"}${seq} の本文`;

export const HOME = "s1";

// card_id を action と request で重ならない値にするのは、同じ seq の Action と UserRequest を並べても取り違えないため。
export const card = (
  kind: ItemKind,
  seq: number,
  parts: Part[] = [{ part: "text", body: bodyOf(kind, seq) }],
) => ({
  key: "c1",
  card_id: kind === "action" ? seq * 10 : seq * 10 + 5,
  parts: parts.map((p) => p.part),
  changed: false,
  label: "c",
  content: { title: "T", parts },
});

export const bodyOfCard = (kind: ItemKind, seq: number, n: number) =>
  `${bodyOf(kind, seq)}（カード ${n}）`;
// cardsOf の card_id は、kind と seq が違っても、同じ kind と seq の中の別のカードでも、重ならない値にする。
export const cardsOf = (kind: ItemKind, seq: number, count: number) =>
  Array.from({ length: count }, (_, k) => ({
    ...card(kind, seq, [{ part: "text", body: bodyOfCard(kind, seq, k + 1) }]),
    key: `c${k + 1}`,
    card_id: card(kind, seq).card_id * 100 + k,
  }));

export interface VersionCard {
  key: string;
  body: string;
  title?: string;
}

export interface ChainSeed {
  // chain に入る seq を古い順に並べ、versions と同じ長さにする。
  seqs: number[];
  versions: VersionCard[][];
  seenThrough?: number | null;
  // compared_with に入る seq で、seqs の中の1つにする。
  comparedWith?: number | null;
  // changed_since_seen に入るカードの key で、versions の最後の VersionCard の key から選ぶ。
  changedSinceSeen?: string[];
  // older_cards に入るカードの key で、versions の最後の VersionCard の key から選ぶ。
  olderCards?: string[];
  // cards の changed を true にするカードの key で、versions の最後の VersionCard の key から選ぶ。
  changed?: string[];
  // removed の要素は、この順のまま removed_cards に入る。
  // removedIn は、versions[i] に key があり versions[i + 1] に無いときの seqs[i + 1] にする。
  // after は、removed の要素を versions の最後のどの VersionCard の後ろに並べるかを key で指し、先頭に並べるなら null にする。
  removed?: {
    key: string;
    removedIn: number;
    after: string | null;
    label?: string;
  }[];
}

const filledChainSeed = ({
  seqs,
  versions,
  seenThrough = null,
  comparedWith = null,
  changedSinceSeen = [],
  olderCards = [],
  changed = [],
  removed = [],
}: ChainSeed): Required<ChainSeed> => ({
  seqs,
  versions,
  seenThrough,
  comparedWith,
  changedSinceSeen,
  olderCards,
  changed,
  removed,
});

const checkedChain = ({
  seqs,
  versions,
  comparedWith,
  changedSinceSeen,
  olderCards,
  changed,
  removed,
}: Required<ChainSeed>): {
  thisSeq: number;
  current: VersionCard[];
  currentKeys: string[];
} => {
  const thisSeq = seqs.at(-1);
  const current = versions.at(-1);
  if (
    thisSeq === undefined ||
    current === undefined ||
    seqs.length !== versions.length
  ) {
    throw new Error("chainOf: seqs と versions は、同じ長さの1つ以上にする");
  }
  if (comparedWith !== null && !seqs.includes(comparedWith)) {
    throw new Error(`chainOf: comparedWith ${comparedWith} が seqs に無い`);
  }
  const currentKeys = current.map((c) => c.key);
  const inThisVersion = (what: string, keys: string[]) => {
    for (const key of keys) {
      if (!currentKeys.includes(key)) {
        throw new Error(`chainOf: ${what} の ${key} がこの版に無い`);
      }
    }
  };
  inThisVersion("changedSinceSeen", changedSinceSeen);
  inThisVersion("olderCards", olderCards);
  inThisVersion("changed", changed);
  for (const r of removed) {
    if (currentKeys.includes(r.key)) {
      throw new Error(`chainOf: 外したカード ${r.key} がこの版にある`);
    }
    if (versions.every((cards) => cards.every((c) => c.key !== r.key))) {
      throw new Error(`chainOf: 外したカード ${r.key} がどの版にも無い`);
    }
    if (!seqs.includes(r.removedIn)) {
      throw new Error(`chainOf: removedIn ${r.removedIn} が seqs に無い`);
    }
  }
  return { thisSeq, current, currentKeys };
};

const versionCardContent = (c: VersionCard): CardContent => ({
  ...(c.title === undefined ? {} : { title: c.title }),
  parts: [{ part: "text", body: c.body }],
});

const chainCardIds = (
  kind: ItemKind,
  thisSeq: number,
  versions: VersionCard[][],
): { contents: Map<number, CardContent>; idsOf: Map<string, number>[] } => {
  const contents = new Map<number, CardContent>();
  let nextId = 1_000_000 * thisSeq + (kind === "action" ? 0 : 500_000);
  const idsOf: Map<string, number>[] = [];
  for (const [v, cards] of versions.entries()) {
    const before = versions[v - 1];
    const ids = new Map<string, number>();
    for (const c of cards) {
      const prev = before?.find((x) => x.key === c.key);
      const inherited =
        prev !== undefined && prev.title === c.title && prev.body === c.body
          ? idsOf[v - 1]?.get(c.key)
          : undefined;
      const id = inherited ?? nextId++;
      ids.set(c.key, id);
      if (inherited === undefined) {
        contents.set(id, versionCardContent(c));
      }
    }
    idsOf.push(ids);
  }
  return { contents, idsOf };
};

// ChainSeed の値どうしが、shared/store が作りうる組み合わせかは確かめない。
// chainOf が振る card_id は、shared/store/card-plan.ts の planCards に合わせる。
export const chainOf = (
  kind: ItemKind,
  seed: ChainSeed,
): {
  fields: ScreenHistory & { cards: ScreenAction["cards"] };
  history: CardHistory;
} => {
  const full = filledChainSeed(seed);
  const {
    seqs,
    versions,
    seenThrough,
    comparedWith,
    changedSinceSeen,
    olderCards,
    changed,
    removed,
  } = full;
  const { thisSeq, current, currentKeys } = checkedChain(full);
  const { contents, idsOf } = chainCardIds(kind, thisSeq, versions);
  const currentIds = idsOf.at(-1) ?? new Map<string, number>();
  const idOfKey = (key: string) => currentIds.get(key) ?? -1;

  const cards = current.map((c) => {
    const id = idOfKey(c.key);
    const content = versionCardContent(c);
    return {
      key: c.key,
      card_id: id,
      parts: content.parts.map((p) => p.part),
      changed: changed.includes(c.key),
      label: cardLabel(content) ?? "",
      content,
    };
  });
  const history: CardHistory = {
    seqs,
    cards: [...currentKeys, ...removed.map((r) => r.key)].map((key) => ({
      key,
      card_ids: idsOf.map((m) => m.get(key) ?? null),
    })),
    contents: [...contents].map(([cardId, content]) => {
      const label = cardLabel(content);
      return {
        card_id: cardId,
        ...(label === undefined ? {} : { label }),
        content,
      };
    }),
  };
  return {
    fields: {
      chain: seqs,
      seen_through: seenThrough,
      compared_with: comparedWith,
      changed_since_seen: changedSinceSeen.map(idOfKey),
      older_cards: olderCards.map(idOfKey),
      removed_cards: removed.map((r): RemovedCardRef => ({
        key: r.key,
        ...(r.label === undefined ? {} : { label: r.label }),
        removed_in: r.removedIn,
        after: r.after,
      })),
      cards,
    },
    history,
  };
};

// choices の label に seq を入れるのは、Action ごとに違う accessible name のボタンにするため。
export const action = (
  seq: number,
  fields: Partial<ScreenAction> = {},
): ScreenAction => ({
  seq,
  title: `Action ${seq}`,
  question: `Q${seq}?`,
  ok_forecast: "high",
  need_forecast: "high",
  on_ok: "ok",
  on_ng: "ng",
  replaces_seq: null,
  created_at: `2026-11-16T10:${String(seq).padStart(2, "0")}:00Z`,
  created_turn: 1,
  choices: [
    {
      key: "ok",
      label: `A${seq} を進める`,
      kind: "approved",
      reason: null,
      recommended: false,
    },
  ],
  cards: [card("action", seq)],
  decisions: [],
  comments: [],
  replaced_by: null,
  chain: [seq],
  seen_through: null,
  compared_with: null,
  changed_since_seen: [],
  older_cards: [],
  removed_cards: [],
  current: null,
  editable: true,
  ...fields,
});

// request の created_at は、seq に関わらず、action のどの created_at よりも後にする。
export const request = (
  seq: number,
  fields: Partial<ScreenRequest> = {},
): ScreenRequest => ({
  seq,
  title: `Request ${seq}`,
  type: "work",
  question: null,
  choices: [],
  cards: [card("request", seq)],
  replaces_seq: null,
  created_at: `2026-11-16T11:${String(seq).padStart(2, "0")}:00Z`,
  created_turn: 1,
  comments: [],
  chain: [seq],
  seen_through: null,
  compared_with: null,
  changed_since_seen: [],
  older_cards: [],
  removed_cards: [],
  current: null,
  editable: true,
  ...fields,
});

export const comment = (id: number, seq: number, text: string): Comment => ({
  comment_id: id,
  seq,
  card_id: null,
  text,
  created_at: "2026-11-16T10:00:00Z",
  updated_at: null,
});

// agent と place は、apps/ui/client/src/sessionOrigin.ts の APP_LINKS にある組み合わせにする。
export const screenSession = {
  turn: 1,
  workspace: "o/r",
  agent: "claude-code",
  place: "cloud",
};

export const sessionRow = (id: string, open = 0): SessionSummary => ({
  id,
  workspace: "o/r",
  open_actions: open,
  open_requests: 0,
});

export const term = (id: number, word: string, body: string): ScreenTerm => ({
  id,
  term: word,
  body,
  workspace: "o/r",
  session_id: HOME,
});
