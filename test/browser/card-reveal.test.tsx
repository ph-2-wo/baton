import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, newServer, seedHistory } from "./gateway-fake";
import { action, chainOf } from "./gateway-seed";
import {
  controlled,
  paragraphs,
  pressedOf,
  scrollBodyToEnd,
  spanInBody,
} from "./body-scroll";
import { openCards } from "./card-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

beforeEach(() => {
  fakeState.server = newServer();
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

const serveTwoVersions = (before: string, now: string) => {
  const { fields, history } = chainOf("action", {
    seqs: [1, 2],
    versions: [[{ key: "c", body: before }], [{ key: "c", body: now }]],
    seenThrough: 1,
    comparedWith: 1,
    changedSinceSeen: ["c"],
    changed: ["c"],
  });
  fakeState.server = newServer({ actions: [action(2, fields)] });
  seedHistory(fakeState.server, "action", 2, history);
};

const card = () => page.getByRole("article").first();
const mark = () => card().getByRole("button", { name: "前の文", exact: true });

// 段落を先に足すのは、本文を縦にスクロールできる高さにするため。
const lead = `${paragraphs("前置き", 30)}\n\n`;

const places = [
  { where: "段落", body: (word: string) => `末尾は${word}文です。` },
  {
    where: "表のセル",
    body: (word: string) => `| 列 |\n| --- |\n| 末尾は${word}文です。 |`,
  },
];

// 表のセルでは、押すと前の文がセルの中に開いて last を getByText で探し直せなくなるので、押す前に pressedOf で取る。
const openAtEnd = async (body: (word: string) => string, old: string) => {
  serveTwoVersions(`${lead}${body(old)}`, `${lead}${body("新しい")}`);
  await openCards(card());
  const last = card().getByText("末尾は新しい文です。");
  const pressed = pressedOf(last);
  scrollBodyToEnd(last);
  await userEvent.click(last);
  await expect.element(mark()).toHaveAttribute("aria-expanded", "true");
  return pressed;
};

describe("本文の末尾で前の文を開く", () => {
  it.each(places)(
    "変わった所（$where）を押すと、開いた前の文がはみ出さない所まで本文を送る",
    async ({ body }) => {
      await openAtEnd(body, "古い");
      await expect
        .poll(() => spanInBody(controlled(mark())))
        .toMatchObject({ topInside: true, bottomInside: true });
    },
  );

  it.each(places)(
    "変わった所（$where）の前の文が本文より高いときは、押した所が本文の上端に残る所で止める",
    async ({ body }) => {
      const pressed = await openAtEnd(body, "長い古い".repeat(400));
      await expect
        .poll(() => spanInBody(pressed))
        .toMatchObject({ topInside: true, topAtBodyTop: true });
    },
  );
});
