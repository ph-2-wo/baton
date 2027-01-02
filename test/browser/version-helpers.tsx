import { expect } from "vitest";
import { page, type Locator } from "vitest/browser";
import { cardOf } from "./card-helpers";
import { fakeState, newServer, seedEarlier } from "./gateway-fake";
import { action, chainOf, type VersionCard } from "./gateway-seed";
import { IN_VIEW, pressOnProg } from "./lane-helpers";

export const A_TEXT = "A は変わらない文です。";
const a: VersionCard = { key: "a", body: A_TEXT, title: "A 見出し" };
const b = (n: number): VersionCard => ({
  key: "b",
  body: `B の${String(n)}つ目の文です。`,
  title: `B 見出し${String(n)}`,
});
const c = (n: number): VersionCard => ({
  key: "c",
  body: `変わらない段落です。\n\nC の${String(n)}つ目の文です。`,
  title: "C 見出し",
});
const d: VersionCard = { key: "d", body: "D を足した文です。" };

// バージョン 1・2・3 の seq は 1・3・4 で、N2 は別の行。
// B の中身はバージョン 2 で、C の中身は全部のバージョンで変わり、X はバージョン 3 で外れ、D はバージョン 3 で足される。
export const mainChain = () =>
  chainOf("action", {
    seqs: [1, 3, 4],
    versions: [
      [a, b(1), c(1), { key: "x", body: "X の1つ目の文です。" }],
      [a, b(2), c(2), { key: "x", body: "X の2つ目の文です。" }],
      [a, b(2), c(3), d],
    ],
    earlierFields: [
      { title: "1つ目の題", question: "1つ目の問い？" },
      { title: "2つ目の題", question: "今の問い？" },
    ],
    seenThrough: 3,
    comparedWith: 3,
    changedSinceSeen: ["c", "d"],
    olderCards: ["b"],
    changed: ["c", "d"],
    removed: [{ key: "x", removedIn: 4, after: "c", label: "X 見出し" }],
  });

export const serveMain = ({ fields, earlier } = mainChain()) => {
  fakeState.server = newServer({
    actions: [
      action(2),
      action(4, { ...fields, title: "今の題", question: "今の問い？" }),
    ],
  });
  seedEarlier(fakeState.server, "action", 4, earlier);
};

export const NOW = "/sessions/s1?at=N4";

export const clockOf = (card: Locator) =>
  card.getByRole("button", { name: "バージョン", exact: true });
export const versionDialog = () =>
  page.getByRole("dialog", { name: "バージョン", exact: true });
export const versionPane = () =>
  page.getByRole("complementary", { name: "バージョン", exact: true });

const seqOf = (n: number) => `N${String([1, 3, 4][n - 1])}`;
// n は 1 から数えたバージョンで、card は、開いたカードの、そのバージョンでの様子を伝える文。
export const viewButton = (n: number, card = "(、このカード.*)?") =>
  page.getByRole("button", {
    name: new RegExp(`^バージョン${String(n)}（${seqOf(n)}）${card}$`, "u"),
  });
export const compareButton = (n: number) =>
  page.getByRole("button", {
    name: `バージョン${String(n)}（${seqOf(n)}）と比べる`,
    exact: true,
  });
export const comparedWith = (id: string) =>
  page.getByRole("img", { name: `${id} と比べている`, exact: true });

export const cardC = () => cardOf("C 見出し");
export const cardB = () => cardOf("B 見出し");
export const changedMark = (card: Locator) =>
  card.getByRole("img", { name: "変わった", exact: true });
export const olderMark = (card: Locator) =>
  card.getByRole("img", { name: "前に変わった", exact: true });

export const headText = (text: string) =>
  page.getByRole("paragraph").filter({ hasText: text });

// NOW は C のカードで開き、key は、そこから card まで Stops を動かすキー。
export const moveTo = async (card: Locator, key: string) => {
  await pressOnProg(1, key);
  await expect.element(card).toBeInViewport(IN_VIEW);
};
