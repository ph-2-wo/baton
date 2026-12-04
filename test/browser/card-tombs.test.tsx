import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import type { CardHistory } from "../../shared/model/responses";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, newServer, seedHistory } from "./gateway-fake";
import { action, chainOf, type VersionCard } from "./gateway-seed";
import { cardOf, openCards } from "./card-helpers";
import {
  controlled,
  paragraphs,
  scrollBodyToEnd,
  spanInBody,
} from "./body-scroll";
import { deckIsReady, pressOnProg, prog } from "./lane-helpers";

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

const a: VersionCard = { key: "a", body: "A の文です。" };
const c: VersionCard = { key: "c", body: "C の文です。" };
const z: VersionCard = { key: "z", body: "Z の文です。" };
const x = (n: number): VersionCard => ({
  key: "x",
  body: `X 第${String(n)}版の文です。`,
  title: `X 見出し${String(n)}`,
});
const y: VersionCard = { key: "y", body: "Y の文です。" };

const serve = ({ fields, history }: ReturnType<typeof chainOf>) => {
  fakeState.server = newServer({ actions: [action(3, fields)] });
  seedHistory(fakeState.server, "action", 3, history);
};

const withTombs = () =>
  chainOf("action", {
    seqs: [1, 2, 3],
    versions: [
      [a, x(1), y, c, z],
      [a, x(2), c, z],
      [a, c],
    ],
    removed: [
      { key: "x", removedIn: 3, after: "a", label: "X の見出し" },
      { key: "y", removedIn: 2, after: "a", label: "Y の文" },
      { key: "z", removedIn: 3, after: "c" },
    ],
  });

// テストが開いた直後に prog を押したりフォーカスを移したりするので、deckIsReady を待つ。
const openTombs = async () => {
  serve(withTombs());
  await openCards(cardOf("A の文です。"));
  await deckIsReady(0, 3);
};

const tomb = (name: string) => page.getByRole("button", { name, exact: true });
const tombX = () => tomb("X の見出し（3版目で外した）");
const tombY = () => tomb("Y の文（2版目で外した）");
const tombZ = () => tomb("外したカード（3版目で外した）");
const opened = () =>
  page
    .getByRole("article")
    .filter({ has: page.getByRole("button", { name: "閉じる", exact: true }) });
const closeButton = () =>
  page.getByRole("button", { name: "閉じる", exact: true });
const pill = (name: string) =>
  opened().getByRole("button", { name, exact: true });
const stops = () => prog(0);

describe("閉じた跡", () => {
  it("名前に外した版を入れ、外した版の番号と見出しを出す。見出しの無い跡は、番号だけ", async () => {
    await openTombs();
    await expect.element(tombX()).toHaveTextContent("X の見出し3");
    await expect.element(tombY()).toHaveTextContent("Y の文2");
    await expect.element(tombZ()).toHaveTextContent("3");
  });

  it("続く跡は、幅 44px の帯に縦に積む", async () => {
    await openTombs();
    const x1 = tombX().element().getBoundingClientRect();
    const y1 = tombY().element().getBoundingClientRect();
    const z1 = tombZ().element().getBoundingClientRect();
    expect(x1.width).toBeCloseTo(44, 0);
    expect(y1.width).toBeCloseTo(44, 0);
    expect(z1.width).toBeCloseTo(44, 0);
    expect(y1.left).toBeCloseTo(x1.left, 0);
    expect(y1.top).toBeGreaterThanOrEqual(x1.bottom - 1);
  });

  it("跡は止まる位置にならない。棒は跡を数えず、1つ送ると跡を飛ばして次のカードに着く", async () => {
    await openTombs();
    await expect.element(stops()).toHaveAttribute("aria-valuemax", "3");
    await pressOnProg(0, "{ArrowRight}");
    await expect.element(stops()).toHaveAttribute("aria-valuenow", "2");
    await expect.element(cardOf("C の文です。")).toBeInViewport({ ratio: 0.5 });
  });

  it("フォーカスが遠くの跡に移ると、束はその跡の手前のカードに揃う（ブラウザが跡を見せようとしてずらさない）", async () => {
    await openTombs();
    const aligned = cardOf("A の文です。")
      .element()
      .getBoundingClientRect().left;
    // focus() で移すのは、Tab キーだと、途中のカード c のボタンにフォーカスが移るたびに Deck がスクロールし、tombZ へ移る場面にならないため。
    tombZ().element().focus();
    await expect
      .poll(() => cardOf("C の文です。").element().getBoundingClientRect().left)
      .toBeCloseTo(aligned, 0);
  });
});

describe("開いた跡", () => {
  it("押すと元の幅のカードに開き、止まる位置が増えて、そのカードへ送る。最後に出ていた版の中身と見出しを出す", async () => {
    await openTombs();
    await userEvent.click(tombX());
    await expect.element(tombX()).not.toBeInTheDocument();
    await expect.element(stops()).toHaveAttribute("aria-valuemax", "4");
    await expect
      .element(opened().getByText("X 第2版の文です。"))
      .toBeInViewport({ ratio: 0.5 });
    await expect
      .element(opened().getByRole("heading", { name: "X 見出し2" }))
      .toBeVisible();
    await expect
      .element(opened().getByRole("button", { name: /コメント/u }))
      .not.toBeInTheDocument();
  });

  it("版の番号で、出ていた版の中身を選べる。外した版の番号は押せない", async () => {
    await openTombs();
    await userEvent.click(tombX());
    await expect
      .element(pill("2版目（N2）"))
      .toHaveAttribute("aria-pressed", "true");
    await expect.element(pill("3版目（N3）")).toBeDisabled();
    await userEvent.click(pill("1版目（N1）"));
    await expect.element(opened().getByText("X 第1版の文です。")).toBeVisible();
    await expect
      .element(opened().getByRole("heading", { name: "X 見出し1" }))
      .toBeVisible();
    await expect
      .element(pill("1版目（N1）"))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("見出しの無いカードは、見出しを出さず、本文だけを出す", async () => {
    await openTombs();
    // tombZ はカード c の後ろにあるので、pressOnProg で Deck を c までスクロールさせてから押す。
    await pressOnProg(0, "{ArrowRight}");
    await userEvent.click(tombZ());
    await expect.element(opened().getByText("Z の文です。")).toBeVisible();
    await expect.element(opened().getByRole("heading")).not.toBeInTheDocument();
  });

  it("閉じるボタンで跡に戻り、開く前にいたカードに戻る。開き直すと、最後に出ていた版から", async () => {
    await openTombs();
    await userEvent.click(tombX());
    await userEvent.click(pill("1版目（N1）"));
    await expect.element(opened().getByText("X 第1版の文です。")).toBeVisible();
    await userEvent.click(closeButton());
    await expect.element(tombX()).toBeVisible();
    await expect.element(opened()).not.toBeInTheDocument();
    await expect.element(stops()).toHaveAttribute("aria-valuemax", "3");
    await expect.element(cardOf("A の文です。")).toBeInViewport({ ratio: 0.5 });
    await expect
      .element(cardOf("C の文です。"))
      .not.toBeInViewport({ ratio: 0.5 });
    await userEvent.click(tombX());
    await expect.element(opened().getByText("X 第2版の文です。")).toBeVisible();
  });

  it("跡を2つ開いても、1つを閉じると、そのカードだけが跡に戻り、もう1つは開いたまま", async () => {
    await openTombs();
    await userEvent.click(tombX());
    await userEvent.click(tombY());
    await expect.poll(() => closeButton().elements().length).toBe(2);
    await userEvent.click(closeButton().last());
    await expect.element(tombY()).toBeVisible();
    await expect.element(tombX()).not.toBeInTheDocument();
    await expect.poll(() => closeButton().elements().length).toBe(1);
  });

  it("開いた跡の版を読めなかったとき、読めなかったことを出す", async () => {
    await openTombs();
    fakeState.server.failing.add("loadCardHistory");
    await userEvent.click(tombX());
    await expect
      .poll(
        () =>
          opened()
            .getByText(/^読み込めませんでした/u)
            .elements().length,
        { timeout: 5000 },
      )
      .toBe(2);
  });
});

describe("外した部品の跡", () => {
  const openGone = async ({
    lead = "",
    goneBody = "外れた部品の文です。",
  }: { lead?: string; goneBody?: string } = {}) => {
    const chain = chainOf("action", {
      seqs: [1, 2, 3],
      versions: [
        [{ key: "c", body: "G 第1版の文です。" }],
        [{ key: "c", body: `${lead}G 第2版の文です。` }],
        [{ key: "c", body: `${lead}G 第3版の文です。` }],
      ],
      seenThrough: 2,
      comparedWith: 2,
      changedSinceSeen: ["c"],
      changed: ["c"],
    });
    const secondOf = (h: CardHistory) => {
      const found = h.contents.find((k) =>
        k.content.parts.some(
          (p) => p.part === "text" && p.body === `${lead}G 第2版の文です。`,
        ),
      );
      if (found === undefined) {
        throw new Error("A2 の中身が無い");
      }
      found.content.parts.push({ part: "text", body: goneBody });
    };
    secondOf(chain.history);
    serve(chain);
    await openCards(cardOf("G 第3版の文です。"));
  };
  const gone = () =>
    page.getByRole("button", { name: "文章の部品を外した", exact: true });

  it("比べる版にあって今の版に無い部品の跡が出て、押すと前の部品が開き、もう一度押すか開いた箱を押すと閉じる", async () => {
    await openGone();
    await expect.element(gone()).toHaveAttribute("aria-expanded", "false");
    await expect
      .element(page.getByText("外れた部品の文です。"))
      .not.toBeInTheDocument();
    await userEvent.click(gone());
    await expect.element(gone()).toHaveAttribute("aria-expanded", "true");
    await expect.element(page.getByText("外れた部品の文です。")).toBeVisible();
    await userEvent.click(gone());
    await expect.element(gone()).toHaveAttribute("aria-expanded", "false");
    await expect
      .element(page.getByText("外れた部品の文です。"))
      .not.toBeInTheDocument();
    await userEvent.click(gone());
    await userEvent.click(page.getByText("外れた部品の文です。"));
    await expect.element(gone()).toHaveAttribute("aria-expanded", "false");
    await expect
      .element(page.getByText("外れた部品の文です。"))
      .not.toBeInTheDocument();
  });

  // 段落を先に足すのは、本文（.cb）を縦にスクロールできる高さにするため。
  const lead = `${paragraphs("前置き", 30)}\n\n`;

  it("本文の末尾で押すと、開いた箱がはみ出さない所まで本文を送る", async () => {
    await openGone({ lead });
    scrollBodyToEnd(gone());
    await userEvent.click(gone());
    await expect
      .poll(() => spanInBody(controlled(gone())))
      .toMatchObject({ topInside: true, bottomInside: true });
  });

  it("開いた箱が本文より高いときは、跡が本文の上端に残る所で止め、箱を跡のすぐ下から見せる", async () => {
    await openGone({ lead, goneBody: paragraphs("外れた長い部品", 60) });
    scrollBodyToEnd(gone());
    await userEvent.click(gone());
    await expect
      .poll(() => spanInBody(gone().element()))
      .toMatchObject({ topInside: true, topAtBodyTop: true });
    await expect
      .element(page.getByText("外れた長い部品の1段目の文です。"))
      .toBeInViewport();
  });
});
