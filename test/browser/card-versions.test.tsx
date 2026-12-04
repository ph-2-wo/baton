import { useMemo, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { GlossaryContext } from "../../apps/ui/client/src/Glossary";
import { fakeState, newServer, seedHistory } from "./gateway-fake";
import { action, chainOf, term, type VersionCard } from "./gateway-seed";
import { cardOf, goToCard, openCards, pastCardAt } from "./card-helpers";
import { deckIsReady, oddOne, pressOnRail } from "./lane-helpers";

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

const SAME = "変わらない段落です。";
const a: VersionCard = { key: "a", body: "A は変わらない文です。" };
const b2: VersionCard = {
  key: "b",
  body: "B 第2版の文です。",
  title: "B 見出し2",
};
const AT = { a: 0, b: 1, c: 2, d: 3 } as const;
const mainChain = () =>
  chainOf("action", {
    seqs: [1, 2, 3],
    versions: [
      [
        a,
        { key: "b", body: "B 第1版の文です。", title: "B 見出し1" },
        { key: "c", body: `${SAME}\n\nC 第1版の文です。` },
      ],
      [a, b2, { key: "c", body: `${SAME}\n\nC 第2版の文です。` }],
      [
        a,
        b2,
        { key: "c", body: `${SAME}\n\nC 第3版の文です。` },
        { key: "d", body: "D を足した文です。" },
      ],
    ],
    seenThrough: 2,
    comparedWith: 2,
    changedSinceSeen: ["c", "d"],
    olderCards: ["b"],
    changed: ["c", "d"],
  });

// bodies は版ごとの本文で、最後が今の版。
const singleChain = (bodies: string[]) => {
  const seqs = bodies.map((_, i) => i + 1);
  const last = seqs.length;
  return chainOf("action", {
    seqs,
    versions: bodies.map((body) => [{ key: "c", body }]),
    seenThrough: last - 1,
    comparedWith: last - 1,
    changedSinceSeen: ["c"],
    changed: ["c"],
  });
};

const serve = (
  { fields, history }: ReturnType<typeof chainOf>,
  seq: number,
) => {
  fakeState.server = newServer({ actions: [action(seq, fields)] });
  seedHistory(fakeState.server, "action", seq, history);
};

const openMain = async () => {
  serve(mainChain(), 3);
  await openCards(cardOf("C 第3版の文です。"));
};

const cardAt = (k: number) => page.getByRole("article").nth(k);
const historyButton = (k: number) =>
  cardAt(k).getByRole("button", { name: "前の版", exact: true });
const pill = (k: number, name: string) =>
  cardAt(k).getByRole("button", { name, exact: true });
const pills = (k: number) => cardAt(k).getByRole("button", { name: /版目/u });
const marks = (k: number) =>
  cardAt(k).getByRole("button", { name: "前の文", exact: true });
const openHistory = async (k: number) => {
  await userEvent.click(historyButton(k));
};

describe("版のボタン", () => {
  it("変わったカードと前に変わったカードには印と版のボタンがあり、変わっていないカードには無い", async () => {
    await openMain();
    await expect
      .element(cardAt(AT.c).getByRole("img", { name: "変わった", exact: true }))
      .toBeInTheDocument();
    await expect
      .element(cardAt(AT.d).getByRole("img", { name: "変わった", exact: true }))
      .toBeInTheDocument();
    await expect
      .element(
        cardAt(AT.b).getByRole("img", { name: "前に変わった", exact: true }),
      )
      .toBeInTheDocument();
    for (const k of [AT.b, AT.c, AT.d]) {
      await expect.element(historyButton(k)).toBeInTheDocument();
    }
    await expect.element(historyButton(AT.a)).not.toBeInTheDocument();
    await expect.element(cardAt(AT.a).getByRole("img")).not.toBeInTheDocument();
  });

  it("変わっていないカードにも、見出しがあれば、印を付けずに見出しを出す", async () => {
    const t: VersionCard = {
      key: "t",
      body: "T の文です。",
      title: "T 見出し",
    };
    serve(
      chainOf("action", {
        seqs: [1, 2],
        versions: [[t], [t]],
        seenThrough: 1,
        comparedWith: 1,
      }),
      2,
    );
    await openCards(cardOf("T の文です。"));
    await expect
      .element(cardAt(0).getByRole("heading", { name: "T 見出し" }))
      .toBeVisible();
    await expect.element(cardAt(0).getByRole("img")).not.toBeInTheDocument();
  });

  it("押すと版の番号が並んで押している状態になり、もう一度押すと番号が消えて戻る", async () => {
    await openMain();
    await expect
      .element(historyButton(AT.c))
      .toHaveAttribute("aria-pressed", "false");
    await expect.element(pills(AT.c)).not.toBeInTheDocument();
    await openHistory(AT.c);
    await expect
      .element(historyButton(AT.c))
      .toHaveAttribute("aria-pressed", "true");
    await expect.element(pill(AT.c, "3版目（N3）")).toBeVisible();
    await openHistory(AT.c);
    await expect
      .element(historyButton(AT.c))
      .toHaveAttribute("aria-pressed", "false");
    await expect.element(pills(AT.c)).not.toBeInTheDocument();
  });

  it("同じ中身が続く版は「2–3」とまとめ、そのカードが無い版の番号は押せない", async () => {
    await openMain();
    await deckIsReady(0, 5);
    await goToCard(0, AT.b, 5);
    await openHistory(AT.b);
    await expect.element(pill(AT.b, "1版目（N1）")).toBeEnabled();
    await expect
      .element(pill(AT.b, "2版目から3版目（N2〜N3）"))
      .toHaveTextContent("2–3");
    await expect.element(pill(AT.b, "2版目から3版目（N2〜N3）")).toBeEnabled();
    await goToCard(0, AT.d, 5);
    await openHistory(AT.d);
    await expect.element(pill(AT.d, "1版目から2版目（N1〜N2）")).toBeDisabled();
    await expect.element(pill(AT.d, "3版目（N3）")).toBeEnabled();
  });

  it("今の版の番号に点があり、選んだ版の番号だけが、色が違い押している状態になる", async () => {
    await openMain();
    await openHistory(AT.c);
    await userEvent.click(pill(AT.c, "2版目（N2）"));
    await expect
      .element(pill(AT.c, "2版目（N2）"))
      .toHaveAttribute("aria-pressed", "true");
    await expect
      .element(pill(AT.c, "1版目（N1）"))
      .toHaveAttribute("aria-pressed", "false");
    await expect
      .element(pill(AT.c, "3版目（N3）"))
      .toHaveAttribute("aria-pressed", "false");
    await expect
      .poll(() =>
        oddOne(
          pills(AT.c)
            .elements()
            .map((el) => getComputedStyle(el).backgroundColor),
        ),
      )
      .toBe(1);
    // ::after の content を比べるのは、点を Versions のボタンの ::after で描いているため。
    await expect
      .poll(() =>
        oddOne(
          pills(AT.c)
            .elements()
            .map((el) => getComputedStyle(el, "::after").content),
        ),
      )
      .toBe(2);
  });

  it("前の版の番号を押すと、そのカードがその版の中身と見出しに替わって背景が淡くなる。今の版の番号を押すと戻る", async () => {
    await openMain();
    await deckIsReady(0, 5);
    await goToCard(0, AT.b, 5);
    await openHistory(AT.b);
    await userEvent.click(pill(AT.b, "1版目（N1）"));
    await expect
      .element(cardAt(AT.b).getByText("B 第1版の文です。"))
      .toBeVisible();
    await expect
      .element(cardAt(AT.b).getByRole("heading", { name: "B 見出し1" }))
      .toBeVisible();
    await expect
      .element(cardAt(AT.b).getByText("B 第2版の文です。"))
      .not.toBeInTheDocument();
    await expect.poll(pastCardAt).toBe(AT.b);
    await userEvent.click(pill(AT.b, "2版目から3版目（N2〜N3）"));
    await expect
      .element(cardAt(AT.b).getByText("B 第2版の文です。"))
      .toBeVisible();
    await expect
      .element(cardAt(AT.b).getByRole("heading", { name: "B 見出し2" }))
      .toBeVisible();
    await expect.poll(pastCardAt).toBe(-1);
  });

  it("1版目と今の版の間の版の番号を押すと、そのカードがその版の中身に替わる", async () => {
    await openMain();
    await deckIsReady(0, 5);
    await openHistory(AT.c);
    await userEvent.click(pill(AT.c, "2版目（N2）"));
    await expect
      .element(cardAt(AT.c).getByText("C 第2版の文です。"))
      .toBeVisible();
    await expect
      .element(cardAt(AT.c).getByText("C 第3版の文です。"))
      .not.toBeInTheDocument();
  });

  it("今の版を含む番号を押しても、前の版の見た目にならない（押している状態は今の版のまま）", async () => {
    await openMain();
    await deckIsReady(0, 5);
    await goToCard(0, AT.b, 5);
    await openHistory(AT.b);
    await userEvent.click(pill(AT.b, "1版目（N1）"));
    await expect.poll(pastCardAt).toBe(AT.b);
    await userEvent.click(pill(AT.b, "2版目から3版目（N2〜N3）"));
    await expect.poll(pastCardAt).toBe(-1);
    await expect
      .element(pill(AT.b, "2版目から3版目（N2〜N3）"))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("前の版を見ている間に版のボタンを押すと、今の版に戻って番号が消える", async () => {
    await openMain();
    await deckIsReady(0, 5);
    await goToCard(0, AT.b, 5);
    await openHistory(AT.b);
    await userEvent.click(pill(AT.b, "1版目（N1）"));
    await expect.poll(pastCardAt).toBe(AT.b);
    await openHistory(AT.b);
    await expect
      .element(cardAt(AT.b).getByText("B 第2版の文です。"))
      .toBeVisible();
    await expect.element(pills(AT.b)).not.toBeInTheDocument();
    await expect.poll(pastCardAt).toBe(-1);
  });

  it("前の版を通信の失敗で読めなかったとき、版の番号の代わりに、読み込めなかったとだけ出す", async () => {
    serve(mainChain(), 3);
    fakeState.server.failing.add("loadCardHistory");
    await openCards(cardOf("C 第3版の文です。"));
    await openHistory(AT.c);
    await expect
      .element(cardAt(AT.c).getByText("読み込めませんでした"), {
        timeout: 5000,
      })
      .toBeVisible();
    await expect.element(pills(AT.c)).not.toBeInTheDocument();
  });

  it("前の版がもう無いとき、もう読めないと出す", async () => {
    serve(mainChain(), 3);
    fakeState.server.histories.clear();
    await openCards(cardOf("C 第3版の文です。"));
    await openHistory(AT.c);
    await expect
      .element(cardAt(AT.c).getByText("このカードの前の版は、もうありません"), {
        timeout: 5000,
      })
      .toBeVisible();
    await expect.element(pills(AT.c)).not.toBeInTheDocument();
  });

  it("前の版の読み込みが、原因が分からない類（4xx で場面に無い種類）で失敗したとき、短い文を出す", async () => {
    serve(mainChain(), 3);
    fakeState.server.failingWith.set("loadCardHistory", {
      status: 404,
      code: "session_not_found",
    });
    await openCards(cardOf("C 第3版の文です。"));
    await openHistory(AT.c);
    await expect
      .element(
        cardAt(AT.c).getByText("読み込めませんでした", { exact: true }),
        {
          timeout: 5000,
        },
      )
      .toBeVisible();
  });

  it("版の番号が横にはみ出すとき、開くと今の版の番号が見える位置になる", async () => {
    const bodies = Array.from(
      { length: 30 },
      (_, i) => `C 第${String(i + 1)}版の文です。`,
    );
    serve(singleChain(bodies), 30);
    await openCards(cardOf("C 第30版の文です。"));
    await openHistory(0);
    await expect
      .element(pill(0, "30版目（N30）"))
      .toBeInViewport({ ratio: 0.9 });
    await expect.element(pill(0, "1版目（N1）")).not.toBeInViewport();
  });
});

describe("変わった所の印", () => {
  it("変わった段落にだけ前の文の縦線があり、足したカードと変わっていないカードには無い", async () => {
    await openMain();
    await expect.poll(() => marks(AT.c).elements().length).toBe(1);
    await expect.poll(() => marks(AT.d).elements().length).toBe(0);
    await expect.poll(() => marks(AT.a).elements().length).toBe(0);
  });

  it("前の版を選んでいる間は、変わった所の印を付けない", async () => {
    await openMain();
    await expect.poll(() => marks(AT.c).elements().length).toBe(1);
    await openHistory(AT.c);
    await userEvent.click(pill(AT.c, "1版目（N1）"));
    await expect
      .element(cardAt(AT.c).getByText("C 第1版の文です。"))
      .toBeVisible();
    await expect.poll(() => marks(AT.c).elements().length).toBe(0);
    await userEvent.click(pill(AT.c, "3版目（N3）"));
    await expect.poll(() => marks(AT.c).elements().length).toBe(1);
  });

  it("いま見ている行とその前後の行の変わったカードにだけ印が出て、離れた行は、その行へ移ると出る", async () => {
    const rows = [11, 12, 13].map((seq) => ({
      seq,
      ...singleChain([
        `行${String(seq)} 第1版の文です。`,
        `行${String(seq)} 第2版の文です。`,
      ]),
    }));
    fakeState.server = newServer({
      actions: rows.map((r) => action(r.seq, r.fields)),
    });
    for (const r of rows) {
      seedHistory(fakeState.server, "action", r.seq, r.history);
    }
    const markOf = (seq: number) =>
      cardOf(`行${String(seq)} 第2版`).getByRole("button", {
        name: "前の文",
        exact: true,
      });
    await openCards(cardOf("行11 第2版"));
    await expect.element(markOf(11)).toBeInTheDocument();
    await expect.element(markOf(12)).toBeInTheDocument();
    await expect.element(markOf(13)).not.toBeInTheDocument();
    await pressOnRail("{End}");
    await expect.element(markOf(13)).toBeInTheDocument();
  });
});

describe("変わった所を押して前の文を開く", () => {
  const OLD = "C 第2版の文です。";
  const open = async () => {
    await openMain();
    await expect.poll(() => marks(AT.c).elements().length).toBe(1);
  };
  const changedParagraph = () => cardAt(AT.c).getByText("C 第3版の文です。");

  it("変わった段落を押すと前の文が開き、もう一度押すか前の文の箱を押すと閉じる", async () => {
    await open();
    await expect.element(marks(AT.c)).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(changedParagraph());
    await expect.element(marks(AT.c)).toHaveAttribute("aria-expanded", "true");
    await expect.element(cardAt(AT.c).getByText(OLD)).toBeVisible();
    await userEvent.click(changedParagraph());
    await expect.element(marks(AT.c)).toHaveAttribute("aria-expanded", "false");
    await expect.element(cardAt(AT.c).getByText(OLD)).not.toBeInTheDocument();
    await userEvent.click(changedParagraph());
    await userEvent.click(cardAt(AT.c).getByText(OLD));
    await expect.element(marks(AT.c)).toHaveAttribute("aria-expanded", "false");
    await expect.element(cardAt(AT.c).getByText(OLD)).not.toBeInTheDocument();
  });

  it("文字を選んでいるときは、押しても開かない", async () => {
    await open();
    const target = changedParagraph().element();
    getSelection()?.selectAllChildren(target);
    // click イベントを dispatchEvent で直に出すのは、ユーザーが文字を選んで指を離したときと同じく、Selection を残したまま click を起こすため。
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await expect.element(marks(AT.c)).toHaveAttribute("aria-expanded", "false");
    await expect.element(cardAt(AT.c).getByText(OLD)).not.toBeInTheDocument();
    getSelection()?.removeAllRanges();
    await userEvent.click(changedParagraph());
    await expect.element(marks(AT.c)).toHaveAttribute("aria-expanded", "true");
  });

  it("入れ子の箇条書きの内側を押すと、内側だけが開く", async () => {
    const list = (word: string) => `- 外の項目 ${word}\n  - 内の項目 ${word}`;
    serve(singleChain([list("古い"), list("新しい")]), 2);
    await openCards(cardAt(0));
    await expect.poll(() => marks(0).elements().length).toBe(2);
    await userEvent.click(
      cardAt(0).getByText("内の項目", { exact: false }).first(),
    );
    await expect
      .element(marks(0).nth(1))
      .toHaveAttribute("aria-expanded", "true");
    await expect
      .element(marks(0).nth(0))
      .toHaveAttribute("aria-expanded", "false");
  });
});

function WithGlossary({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<string | null>(null);
  const value = useMemo(
    () => ({
      terms: new Map([["用語", [term(1, "用語", "説明")]]]),
      open: setOpened,
    }),
    [],
  );
  return (
    <GlossaryContext value={value}>
      {children}
      {opened !== null && <p>語の説明を開いた: {opened}</p>}
    </GlossaryContext>
  );
}

describe("本文の中の用語集の語", () => {
  it("変わった段落の中の用語集の語を押すと、前の文は開かず、語の説明が開く", async () => {
    serve(
      singleChain(["用語を含む第1版の文です。", "用語を含む第2版の文です。"]),
      2,
    );
    await openCards(cardAt(0), {}, (children) => (
      <WithGlossary>{children}</WithGlossary>
    ));
    await expect.poll(() => marks(0).elements().length).toBe(1);
    await userEvent.click(
      cardAt(0).getByRole("button", { name: "用語", exact: true }),
    );
    await expect
      .element(page.getByText("語の説明を開いた: 用語"))
      .toBeVisible();
    await expect.element(marks(0)).toHaveAttribute("aria-expanded", "false");
  });
});
