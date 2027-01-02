import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Locator, page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { fakeState, newServer, savedTexts } from "./gateway-fake";
import { card, comment, action, request } from "./gateway-seed";
import { queryClient } from "../../apps/ui/client/src/queries";
import { openScreen, rail } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const cardsOfNine = () =>
  [1, 2].map((n) => ({
    ...card("action", 9, [
      { part: "text" as const, body: `カード${String(n)}の本文` },
    ]),
    key: `c${String(n)}`,
    card_id: 900 + n,
    label: `見出し${String(n)}`,
  }));
const CARD_1 = 901;
const CARD_2 = 902;

const onCard = (cardId: number, text: string) => ({
  ...comment(600 + cardId, 9, text),
  card_id: cardId,
});

beforeEach(() => {
  fakeState.server = newServer({
    actions: [action(9, { cards: cardsOfNine() })],
  });
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

const sheet = () => page.getByRole("dialog", { name: "コメント" });
const box = () => sheet().getByRole("textbox", { name: "コメント" });
const send = () => sheet().getByRole("button", { name: "送る" });

const cardButton = (n: number) =>
  page.getByRole("button", { name: `見出し${String(n)}にコメント` });
const answerButton = () =>
  page
    .getByRole("article")
    .filter({ hasText: "A9 を進める" })
    .getByRole("button", { name: "コメント", exact: true });
const barButton = () =>
  page
    .getByRole("tablist", { name: "表示するもの" })
    .getByRole("button", { name: "コメント", exact: true });

const savedOnNine = () =>
  fakeState.server.actions.flatMap((a) =>
    a.seq === 9 ? a.chain_comments.map((c) => [c.card_id, c.text]) : [],
  );

// dotOf が getByRole でなく querySelector で取るのは、コメントのボタンの中の点の i 要素に accessible name が無いため。
const dotOf = (button: Locator) => {
  const dot = button.element().querySelector("i");
  if (dot === null) {
    throw new Error("コメントのボタンに点が無い");
  }
  return page.elementLocator(dot);
};

async function writeAndSend(text: string) {
  await userEvent.fill(box(), text);
  await userEvent.click(send());
}

describe("コメントのシートを開く", () => {
  it("開いてすぐ打った文字が、入力欄に入る", async () => {
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(barButton());
    await expect.element(box()).toHaveFocus();
    await userEvent.keyboard("abc");
    await expect.element(box()).toHaveValue("abc");
  });

  it("カードのコメントのボタンを押すと、そのカードの名前を上に出したシートが開き、書いたコメントはそのカードに保存される", async () => {
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(cardButton(2));
    await expect
      .element(sheet().getByText("N9 見出し2", { exact: true }))
      .toBeVisible();
    await writeAndSend("カード2へのコメント");
    await vi.waitFor(() => {
      expect(savedOnNine()).toEqual([[CARD_2, "カード2へのコメント"]]);
    });
  });

  it("シートに書いたまま閉じて、同じ宛先で開き直すと、入力欄は空になる", async () => {
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(cardButton(2));
    await userEvent.fill(box(), "書きかけです");
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet()).not.toBeInTheDocument();
    await userEvent.click(cardButton(2));
    await expect.element(box()).toHaveValue("");
  });

  it("答えのカードのコメントのボタンを押すと、ネクストアクションの問いを上に出したシートが開き、書いたコメントは全体に保存される", async () => {
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(answerButton());
    await expect
      .element(sheet().getByText("N9 Q9?", { exact: true }))
      .toBeVisible();
    await writeAndSend("全体へのコメント");
    await vi.waitFor(() => {
      expect(savedOnNine()).toEqual([[null, "全体へのコメント"]]);
    });
  });

  it("下のバーのコメントのボタンを押すと、ネクストアクションの問いを上に出したシートが開き、書いたコメントは全体に保存される", async () => {
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(barButton());
    await expect
      .element(sheet().getByText("N9 Q9?", { exact: true }))
      .toBeVisible();
    await writeAndSend("全体へのコメント");
    await vi.waitFor(() => {
      expect(savedOnNine()).toEqual([[null, "全体へのコメント"]]);
    });
  });

  it("お願いでも、下のバーのコメントのボタンから、お願いの題名を上に出したシートが開き、書いたコメントはそのお願いに保存される", async () => {
    fakeState.server = newServer({ requests: [request(5)] });
    await openScreen("/sessions/s1?tab=requests&at=N5");
    await userEvent.click(barButton());
    await expect
      .element(sheet().getByText("N5 Request 5", { exact: true }))
      .toBeVisible();
    await writeAndSend("お願いへのコメント");
    await vi.waitFor(() => {
      expect(savedTexts(fakeState.server, "request", 5)).toEqual([
        "お願いへのコメント",
      ]);
    });
  });

  it("シートには、そのネクストアクションの、全体へのコメントとカードへのコメントが並ぶ", async () => {
    fakeState.server = newServer({
      actions: [
        action(9, {
          cards: cardsOfNine(),
          chain_comments: [
            comment(500, 9, "全体の件"),
            onCard(CARD_1, "カードの件"),
          ],
        }),
      ],
    });
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(barButton());
    await expect
      .element(sheet().getByRole("button", { name: /全体の件/u }))
      .toBeVisible();
    await expect
      .element(sheet().getByRole("button", { name: /見出し1.*カードの件/u }))
      .toBeVisible();
  });

  it("書きかけの文は、別の宛先のシートを開くと消えている", async () => {
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(cardButton(1));
    await userEvent.fill(box(), "書きかけの文");
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet()).not.toBeInTheDocument();
    await userEvent.click(cardButton(2));
    await expect.element(box()).toHaveValue("");
  });
});

describe("コメントの点", () => {
  it("カードへのコメントがあると、そのカードのボタンと下のバーのボタンに点が付き、ほかのカードと答えのカードには付かない", async () => {
    fakeState.server = newServer({
      actions: [
        action(9, {
          cards: cardsOfNine(),
          chain_comments: [onCard(CARD_1, "カードの件")],
        }),
      ],
    });
    await openScreen("/sessions/s1?at=N9");
    await expect.element(dotOf(cardButton(1))).toBeVisible();
    await expect.element(dotOf(cardButton(2))).not.toBeVisible();
    await expect.element(dotOf(answerButton())).not.toBeVisible();
    await expect.element(dotOf(barButton())).toBeVisible();
  });

  it("全体へのコメントがあると、答えのカードのボタンと下のバーのボタンに点が付き、カードのボタンには付かない", async () => {
    fakeState.server = newServer({
      actions: [
        action(9, {
          cards: cardsOfNine(),
          chain_comments: [comment(500, 9, "全体の件")],
        }),
      ],
    });
    await openScreen("/sessions/s1?at=N9");
    await expect.element(dotOf(answerButton())).toBeVisible();
    await expect.element(dotOf(barButton())).toBeVisible();
    await expect.element(dotOf(cardButton(1))).not.toBeVisible();
    await expect.element(dotOf(cardButton(2))).not.toBeVisible();
  });

  it("コメントが無いネクストアクションには、どのボタンにも点が付かない", async () => {
    await openScreen("/sessions/s1?at=N9");
    await expect.element(dotOf(cardButton(1))).not.toBeVisible();
    await expect.element(dotOf(answerButton())).not.toBeVisible();
    await expect.element(dotOf(barButton())).not.toBeVisible();
  });
});

describe("コメントのシートが開いているあいだの PageDown", () => {
  it("行を送らない。シートを閉じると、また送る", async () => {
    fakeState.server = newServer({
      actions: [action(9, { cards: cardsOfNine() }), action(10)],
    });
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(barButton());
    await expect.element(sheet()).toBeVisible();
    await userEvent.keyboard("{PageDown}");
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet()).not.toBeInTheDocument();
    await expect
      .element(rail())
      .toHaveAttribute("aria-valuetext", "N9 Action 9");
    await userEvent.keyboard("{PageDown}");
    await expect
      .element(rail())
      .toHaveAttribute("aria-valuetext", "N10 Action 10");
  });
});
