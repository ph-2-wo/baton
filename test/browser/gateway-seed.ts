// ScreenAction・ScreenRequest・EarlierVersion の値を組み立てるだけで、shared/store が計算する changed などは計算しない。
import type { Comment } from "../../shared/model/actions";
import {
  cardLabel,
  type CardContent,
  type Part,
} from "../../shared/model/card";
import type { ScreenTerm } from "../../shared/model/requests";
import type {
  EarlierVersion,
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
  // body の text の後ろに並べる部品。
  more?: Part[];
}

type VersionFields = Partial<Pick<EarlierVersion, "title" | "question">>;

export interface ChainSeed {
  // chain に入る seq を古い順に並べ、versions と同じ長さにする。
  seqs: number[];
  versions: VersionCard[][];
  // 最後より前のバージョンの、古い順の title と question で、無い所は action(seq) か request(seq) と同じ値にする。
  earlierFields?: VersionFields[];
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
  earlierFields = [],
  seenThrough = null,
  comparedWith = null,
  changedSinceSeen = [],
  olderCards = [],
  changed = [],
  removed = [],
}: ChainSeed): Required<ChainSeed> => ({
  seqs,
  versions,
  earlierFields,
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
  const currentKeys = new Set(current.map((c) => c.key));
  const inThisVersion = (what: string, keys: string[]) => {
    for (const key of keys) {
      if (!currentKeys.has(key)) {
        throw new Error(`chainOf: ${what} の ${key} がこのバージョンに無い`);
      }
    }
  };
  inThisVersion("changedSinceSeen", changedSinceSeen);
  inThisVersion("olderCards", olderCards);
  inThisVersion("changed", changed);
  for (const r of removed) {
    if (currentKeys.has(r.key)) {
      throw new Error(`chainOf: 外したカード ${r.key} がこのバージョンにある`);
    }
    if (versions.every((cards) => cards.every((c) => c.key !== r.key))) {
      throw new Error(
        `chainOf: 外したカード ${r.key} がどのバージョンにも無い`,
      );
    }
    if (!seqs.includes(r.removedIn)) {
      throw new Error(`chainOf: removedIn ${r.removedIn} が seqs に無い`);
    }
  }
  return { thisSeq, current };
};

const versionCardContent = (c: VersionCard): CardContent => ({
  ...(c.title === undefined ? {} : { title: c.title }),
  parts: [{ part: "text", body: c.body }, ...(c.more ?? [])],
});

const sameContent = (x: VersionCard, y: VersionCard) =>
  JSON.stringify(versionCardContent(x)) ===
  JSON.stringify(versionCardContent(y));

const chainCardIds = (
  kind: ItemKind,
  thisSeq: number,
  versions: VersionCard[][],
): Map<string, number>[] => {
  let nextId = 1_000_000 * thisSeq + (kind === "action" ? 0 : 500_000);
  const idsOf: Map<string, number>[] = [];
  for (const [v, cards] of versions.entries()) {
    const before = versions[v - 1];
    const ids = new Map<string, number>();
    for (const c of cards) {
      const prev = before?.find((x) => x.key === c.key);
      const inherited =
        prev !== undefined && sameContent(prev, c)
          ? idsOf[v - 1]?.get(c.key)
          : undefined;
      ids.set(c.key, inherited ?? nextId++);
    }
    idsOf.push(ids);
  }
  return idsOf;
};

const versionCards = (
  cards: VersionCard[],
  ids: Map<string, number> | undefined,
  changed: string[],
): ScreenAction["cards"] =>
  cards.map((c) => {
    const content = versionCardContent(c);
    return {
      key: c.key,
      card_id: ids?.get(c.key) ?? -1,
      parts: content.parts.map((p) => p.part),
      changed: changed.includes(c.key),
      label: cardLabel(content) ?? "",
      content,
    };
  });

// ChainSeed の値どうしが、shared/store が作りうる組み合わせかは確かめない。
// chainOf が振る card_id は、shared/store/card-plan.ts の planCards に合わせる。
export const chainOf = (
  kind: ItemKind,
  seed: ChainSeed,
): {
  fields: ScreenHistory & { cards: ScreenAction["cards"] };
  earlier: EarlierVersion[];
} => {
  const full = filledChainSeed(seed);
  const { seqs, versions, changed, removed } = full;
  const { thisSeq, current } = checkedChain(full);
  const idsOf = chainCardIds(kind, thisSeq, versions);
  const idOfKey = (key: string) => idsOf.at(-1)?.get(key) ?? -1;
  const earlier = seqs.slice(0, -1).map((seq, i): EarlierVersion => {
    const fields = {
      ...full.earlierFields[i],
      cards: versionCards(versions[i] ?? [], idsOf[i], []),
    };
    return kind === "action"
      ? { item_kind: "action", ...actionDetail(seq), ...fields }
      : {
          item_kind: "request",
          ...requestDetail(seq),
          ...fields,
          decisions: [],
        };
  });
  return {
    fields: {
      chain: seqs,
      seen_through: full.seenThrough,
      compared_with: full.comparedWith,
      changed_since_seen: full.changedSinceSeen.map(idOfKey),
      older_cards: full.olderCards.map(idOfKey),
      removed_cards: removed.map((r): RemovedCardRef => ({
        key: r.key,
        ...(r.label === undefined ? {} : { label: r.label }),
        removed_in: r.removedIn,
        after: r.after,
      })),
      cards: versionCards(current, idsOf.at(-1), changed),
    },
    earlier,
  };
};

const noHistory = (seq: number) => ({
  chain: [seq],
  seen_through: null,
  compared_with: null,
  changed_since_seen: [],
  older_cards: [],
  removed_cards: [],
  chain_comments: [],
  current: null,
  editable: true,
});

// choices の label に seq を入れるのは、Action ごとに違う accessible name のボタンにするため。
const actionDetail = (seq: number) => ({
  seq,
  title: `Action ${seq}`,
  question: `Q${seq}?`,
  ok_forecast: "high" as const,
  need_forecast: "high" as const,
  on_ok: "ok",
  on_ng: "ng",
  replaces_seq: null,
  created_at: `2026-11-16T10:${String(seq).padStart(2, "0")}:00Z`,
  created_turn: 1,
  choices: [
    {
      key: "ok",
      label: `A${seq} を進める`,
      kind: "approved" as const,
      reason: null,
      recommended: false,
    },
  ],
  cards: [card("action", seq)],
  decisions: [],
  replaced_by: null,
});

export const action = (
  seq: number,
  fields: Partial<ScreenAction> = {},
): ScreenAction => ({
  ...actionDetail(seq),
  ...noHistory(seq),
  ...fields,
});

// request の created_at は、seq に関わらず、action のどの created_at よりも後にする。
const requestDetail = (seq: number) => ({
  seq,
  replaced_by: null,
  title: `Request ${seq}`,
  type: "work" as const,
  question: null,
  choices: [],
  cards: [card("request", seq)],
  replaces_seq: null,
  created_at: `2026-11-16T11:${String(seq).padStart(2, "0")}:00Z`,
  created_turn: 1,
});

export const request = (
  seq: number,
  fields: Partial<ScreenRequest> = {},
): ScreenRequest => ({
  ...requestDetail(seq),
  ...noHistory(seq),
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
