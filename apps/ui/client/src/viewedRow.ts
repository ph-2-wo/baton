import type { Choice, RequestChoice } from "../../../../shared/model/actions";
import type { CardContent } from "../../../../shared/model/card";
import type {
  EarlierVersion,
  ScreenAction,
  ScreenHistory,
  ScreenRequest,
} from "../../../../shared/model/responses";
import { versionHistory } from "../../../../shared/version-history";
import { ANSWER_STOP } from "./deckItems";
import { actionRow, requestRow, type ItemRow } from "./rows";
import type { VersionPick } from "./versionPick";

type Item = ScreenAction | ScreenRequest;

const comparedHistory = (
  versions: readonly Pick<Item, "seq" | "cards">[],
  pick: VersionPick,
): Omit<ScreenHistory, "chain" | "seen_through"> =>
  versionHistory(
    versions.filter((v) => v.seq <= pick.view),
    pick.base,
  );

// 出し直した件の決着の最後は、エージェントが入れた取り下げなので、actor が user の最後の行を使う。
const userDecision = <D extends { actor: "user" | "agent" }>(
  decisions: readonly D[],
): D | null => decisions.findLast((d) => d.actor === "user") ?? null;

function viewedAction(
  item: ScreenAction,
  earlier: readonly EarlierVersion[],
  pick: VersionPick,
): ScreenAction | null {
  const versions = earlier.filter((v) => v.item_kind === "action");
  const history = comparedHistory([...versions, item], pick);
  if (pick.view === item.seq) {
    return { ...item, ...history };
  }
  const version = versions.find((v) => v.seq === pick.view);
  return version === undefined
    ? null
    : {
        ...item,
        ...version,
        ...history,
        current: userDecision(version.decisions),
        editable: false,
      };
}

function viewedRequest(
  item: ScreenRequest,
  earlier: readonly EarlierVersion[],
  pick: VersionPick,
): ScreenRequest | null {
  const versions = earlier.filter((v) => v.item_kind === "request");
  const history = comparedHistory([...versions, item], pick);
  if (pick.view === item.seq) {
    return { ...item, ...history };
  }
  const version = versions.find((v) => v.seq === pick.view);
  return version === undefined
    ? null
    : {
        ...item,
        ...version,
        ...history,
        current: userDecision(version.decisions),
        editable: false,
      };
}

// 返す ItemRow は、id と gone が row と同じで、item の chain と chain_comments も今のバージョンのまま。
// pick のバージョンが earlier に無ければ null。
export function viewedRow(
  row: ItemRow,
  earlier: readonly EarlierVersion[],
  pick: VersionPick,
): ItemRow | null {
  let viewed: ItemRow | null;
  if (row.kind === "action") {
    const item = viewedAction(row.item, earlier, pick);
    viewed = item && actionRow(item);
  } else {
    const item = viewedRequest(row.item, earlier, pick);
    viewed = item && requestRow(item);
  }
  return (
    viewed && { ...viewed, id: row.id, ...(row.gone ? { gone: true } : {}) }
  );
}

export const isPastVersion = (item: Item): boolean =>
  item.seq !== item.chain.at(-1);

export const comparedVersion = (
  item: Item,
  earlier: readonly EarlierVersion[],
): EarlierVersion | undefined =>
  earlier.find((v) => v.seq === item.compared_with);

export const contentAt = (
  version: EarlierVersion | undefined,
  key: string,
): CardContent | undefined =>
  version?.cards.find((c) => c.key === key)?.content;

export const lastContent = (
  item: Item,
  earlier: readonly EarlierVersion[],
  key: string,
): CardContent | undefined =>
  contentAt(
    earlier.findLast(
      (v) => v.seq < item.seq && v.cards.some((c) => c.key === key),
    ),
    key,
  );

type AnyChoice = Pick<Choice | RequestChoice, "key" | "label" | "recommended">;

const sameChoice = (a: AnyChoice, b: AnyChoice) =>
  a.label === b.label && a.recommended === b.recommended;

export interface ChoiceChanges {
  added: ReadonlySet<string>;
  gone: readonly AnyChoice[];
}

// added は、base に無い選択肢と、recommended が base と違う選択肢の key。
// gone は、label が base にだけある選択肢。
export function choiceChanges(
  item: Item | EarlierVersion,
  base: EarlierVersion | undefined,
): ChoiceChanges {
  const before = base?.choices ?? item.choices;
  return {
    added: new Set(
      item.choices
        .filter((c) => before.every((b) => !sameChoice(b, c)))
        .map((c) => c.key),
    ),
    gone: before.filter((b) => item.choices.every((c) => c.label !== b.label)),
  };
}

const opsOf = (v: Item | EarlierVersion) =>
  "on_ok" in v ? [v.on_ok, v.on_ng] : [];

export function isAnswerChanged(
  item: Item | EarlierVersion,
  base: EarlierVersion | undefined,
): boolean {
  if (base === undefined) {
    return false;
  }
  const { added, gone } = choiceChanges(item, base);
  const before = opsOf(base);
  return (
    added.size > 0 ||
    gone.length > 0 ||
    opsOf(item).some((text, i) => text !== before[i])
  );
}

export type CardAt = "same" | "changed" | "absent";

// before は version の1つ前のバージョンで、stop は card.key・removed.key・ANSWER_STOP のどれか。
export function cardAt(
  version: Item | EarlierVersion,
  before: EarlierVersion | undefined,
  stop: string,
): CardAt {
  if (stop === ANSWER_STOP) {
    return isAnswerChanged(version, before) ? "changed" : "same";
  }
  const idIn = (v: Item | EarlierVersion) =>
    v.cards.find((c) => c.key === stop)?.card_id;
  const id = idIn(version);
  if (id === undefined) {
    return "absent";
  }
  return before === undefined || idIn(before) === id ? "same" : "changed";
}
