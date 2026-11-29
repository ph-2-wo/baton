import { cardScreens } from "../model/card-height";
import {
  cardBody,
  cardContent,
  diffParts,
  type CardInput,
} from "../model/card";
import {
  ACTION_CARD_ADVICE,
  ACTION_CARD_LIMITS,
  CARD_HEIGHT,
  CARD_HEIGHT_ADVICE,
  CARD_LIMITS,
  DIFF_LIMITS,
  TEXT_LIMITS,
  charLength,
} from "../model/limits";
import type { RegisterResponse } from "../model/responses";
import type { Parsed } from "../model/validation";
import type { HistoryKind } from "./history";

export interface PrevCard {
  key: string;
  card_id: number;
  body: string;
}
export interface PlannedCard {
  key: string;
  card_id: number;
  diffs: number;
  changed: boolean;
  insert?: { body: string };
}

export function planCards(
  prev: PrevCard[],
  sent: CardInput[],
  order: string[] | undefined,
  firstCardId: number,
  isReplacement: boolean,
  kind: HistoryKind = "action",
): Parsed<PlannedCard[]> {
  const merged = mergeSent(prev, sent, firstCardId, isReplacement, order);
  if (!merged.ok) {
    return merged;
  }
  const ordered = order ? orderCards(merged.value, sent, order) : merged;
  if (!ordered.ok) {
    return ordered;
  }
  const counted = checkCardCounts(ordered.value, kind);
  return counted.ok ? checkCardHeights(counted.value, sent) : counted;
}

const keptCard = (p: PrevCard): PlannedCard => ({
  key: p.key,
  card_id: p.card_id,
  diffs: diffParts(cardContent(p.body)),
  changed: false,
});

function mergeSent(
  prev: PrevCard[],
  sent: CardInput[],
  firstCardId: number,
  isReplacement: boolean,
  order: string[] | undefined,
): Parsed<PlannedCard[]> {
  const list = prev.map(keptCard);
  let next = firstCardId;
  for (const c of sent) {
    const body = cardBody(c);
    const i = prev.findIndex((p) => p.key === c.key);
    if (prev[i]?.body === body) {
      continue;
    }
    const planned: PlannedCard = {
      key: c.key,
      card_id: next++,
      diffs: diffParts(c),
      changed: true,
      insert: { body },
    };
    if (i === -1) {
      if (isReplacement && !order?.includes(c.key)) {
        return {
          ok: false,
          field: "order",
          message: `order must list every card key, including the new card ${c.key}, to add a card in a replacement`,
        };
      }
      list.push(planned);
    } else {
      list[i] = planned;
    }
  }
  return { ok: true, value: list };
}

function orderCards(
  list: PlannedCard[],
  sent: CardInput[],
  order: string[],
): Parsed<PlannedCard[]> {
  const byKey = new Map(list.map((p) => [p.key, p]));
  const ordered: PlannedCard[] = [];
  for (const k of order) {
    const p = byKey.get(k);
    if (p === undefined) {
      return {
        ok: false,
        field: "order",
        message: `order has an unknown card key: ${k}`,
      };
    }
    ordered.push(p);
  }
  const dropped = sent.find((c) => !order.includes(c.key));
  if (dropped) {
    return {
      ok: false,
      field: "order",
      message: `order must include the sent card: ${dropped.key}`,
    };
  }
  return { ok: true, value: ordered };
}

function checkCardCounts(
  out: PlannedCard[],
  kind: HistoryKind,
): Parsed<PlannedCard[]> {
  if (kind === "action" && out.length === 0) {
    return {
      ok: false,
      field: "cards",
      message: "an action must keep at least one card",
    };
  }
  const noun = kind === "action" ? "an action" : "a request";
  if (kind === "action" && out.length > ACTION_CARD_LIMITS.max) {
    return {
      ok: false,
      field: "cards",
      message: `${noun} must have at most ${ACTION_CARD_LIMITS.max} cards (got ${out.length}); ${ACTION_CARD_ADVICE}`,
    };
  }
  if (kind === "request" && out.length > CARD_LIMITS.count) {
    return {
      ok: false,
      field: "cards",
      message: `${noun} must have at most ${CARD_LIMITS.count} cards (got ${out.length})`,
    };
  }
  if (out.reduce((n, p) => n + p.diffs, 0) > DIFF_LIMITS.count) {
    return {
      ok: false,
      field: "cards",
      message: `${noun} must have at most ${DIFF_LIMITS.count} diff parts`,
    };
  }
  return { ok: true, value: out };
}

// cardScreens を小数第 1 位に切り上げるのは、上限をわずかに超えたものが上限と同じ値にならないようにするため。
// 1e-9 は、掛け算の誤差で 1 つ上に切り上がらないための幅。
const roundedScreens = (c: CardInput) =>
  Math.ceil(cardScreens(c) * 10 - 1e-9) / 10;

function checkCardHeights(
  out: PlannedCard[],
  sent: CardInput[],
): Parsed<PlannedCard[]> {
  const changed = new Set(out.filter((p) => p.changed).map((p) => p.key));
  const tall = sent.find(
    (c) => changed.has(c.key) && cardScreens(c) > CARD_HEIGHT.max,
  );
  if (tall) {
    return {
      ok: false,
      field: "cards",
      message: `${CARD_HEIGHT_ADVICE}; the card ${tall.key} is about ${roundedScreens(tall)} screens tall, over the limit of ${CARD_HEIGHT.max}`,
    };
  }
  return { ok: true, value: out };
}

function longCards(
  sent: CardInput[],
  plan: PlannedCard[],
): { key: string; index: number; length: number }[] {
  const changed = new Set(plan.filter((p) => p.changed).map((p) => p.key));
  return sent.flatMap((c) => {
    if (!changed.has(c.key)) {
      return [];
    }
    return c.parts.flatMap((p, index) => {
      if (p.part !== "text") {
        return [];
      }
      const length = charLength(p.body);
      return length > TEXT_LIMITS.warn ? [{ key: c.key, index, length }] : [];
    });
  });
}

function tallCards(
  sent: CardInput[],
  plan: PlannedCard[],
): { key: string; screens: number }[] {
  const changed = new Set(plan.filter((p) => p.changed).map((p) => p.key));
  return sent.flatMap((c) =>
    changed.has(c.key) && cardScreens(c) > CARD_HEIGHT.warn
      ? [{ key: c.key, screens: roundedScreens(c) }]
      : [],
  );
}

export function cardWarning(
  sent: CardInput[],
  plan: PlannedCard[],
): Pick<NonNullable<RegisterResponse["warning"]>, "long_cards" | "tall_cards"> {
  const long = longCards(sent, plan);
  const tall = tallCards(sent, plan);
  return {
    ...(long.length > 0 ? { long_cards: long } : {}),
    ...(tall.length > 0 ? { tall_cards: tall } : {}),
  };
}

export const plannedSummary = (
  plan: PlannedCard[],
): RegisterResponse["cards"] =>
  plan.map(({ key, card_id, changed }) => ({ key, card_id, changed }));
