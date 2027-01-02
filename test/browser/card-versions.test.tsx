import { useMemo, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { GlossaryContext } from "../../apps/ui/client/src/Glossary";
import { fakeState, newServer, seedEarlier } from "./gateway-fake";
import { action, chainOf, term, type VersionCard } from "./gateway-seed";
import { cardOf, openCards } from "./card-helpers";
import { pressOnRail } from "./lane-helpers";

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
  body: "B の2つ目の文です。",
  title: "B 見出し2",
};
const AT = { a: 0, b: 1, c: 2, d: 3 } as const;
const mainChain = () =>
  chainOf("action", {
    seqs: [1, 2, 3],
    versions: [
      [
        a,
        { key: "b", body: "B の1つ目の文です。", title: "B 見出し1" },
        { key: "c", body: `${SAME}\n\nC の1つ目の文です。` },
      ],
      [a, b2, { key: "c", body: `${SAME}\n\nC の2つ目の文です。` }],
      [
        a,
        b2,
        { key: "c", body: `${SAME}\n\nC の3つ目の文です。` },
        { key: "d", body: "D を足した文です。" },
      ],
    ],
    seenThrough: 2,
    comparedWith: 2,
    changedSinceSeen: ["c", "d"],
    olderCards: ["b"],
    changed: ["c", "d"],
  });

// bodies はバージョンごとの本文で、最後が今のバージョン。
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
  { fields, earlier }: ReturnType<typeof chainOf>,
  seq: number,
) => {
  fakeState.server = newServer({ actions: [action(seq, fields)] });
  seedEarlier(fakeState.server, "action", seq, earlier);
};

const openMain = async () => {
  serve(mainChain(), 3);
  await openCards(cardOf("C の3つ目の文です。"));
};

const cardAt = (k: number) => page.getByRole("article").nth(k);
const clock = (k: number) =>
  cardAt(k).getByRole("button", { name: "バージョン", exact: true });
const marks = (k: number) =>
  cardAt(k).getByRole("button", { name: "前の文", exact: true });

describe("カードの印と、時計のボタン", () => {
  it("変わったカードと前に変わったカードに印を付け、変わっていないカードには付けない。時計のボタンは、どのカードにもある", async () => {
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
    for (const k of [AT.a, AT.b, AT.c, AT.d, 4]) {
      await expect.element(clock(k)).toBeInTheDocument();
    }
    await expect.element(cardAt(AT.a).getByRole("img")).not.toBeInTheDocument();
  });

  it("出し直していない件のカードには、時計のボタンが無い", async () => {
    serve(chainOf("action", { seqs: [1], versions: [[a]] }), 1);
    await openCards(cardOf("A は変わらない文です。"));
    await expect.element(clock(0)).not.toBeInTheDocument();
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
});

describe("変わった所の印", () => {
  it("変わった段落にだけ前の文の縦線があり、足したカードと変わっていないカードには無い", async () => {
    await openMain();
    await expect.poll(() => marks(AT.c).elements().length).toBe(1);
    await expect.poll(() => marks(AT.d).elements().length).toBe(0);
    await expect.poll(() => marks(AT.a).elements().length).toBe(0);
  });

  it("いま見ている行とその前後の行の変わったカードにだけ印が出て、離れた行は、その行へ移ると出る", async () => {
    const rows = [11, 12, 13].map((seq) => ({
      seq,
      ...singleChain([
        `行${String(seq)} の1つ目の文です。`,
        `行${String(seq)} の2つ目の文です。`,
      ]),
    }));
    fakeState.server = newServer({
      actions: rows.map((r) => action(r.seq, r.fields)),
    });
    for (const r of rows) {
      seedEarlier(fakeState.server, "action", r.seq, r.earlier);
    }
    const markOf = (seq: number) =>
      cardOf(`行${String(seq)} の2つ目`).getByRole("button", {
        name: "前の文",
        exact: true,
      });
    await openCards(cardOf("行11 の2つ目"));
    await expect.element(markOf(11)).toBeInTheDocument();
    await expect.element(markOf(12)).toBeInTheDocument();
    await expect.element(markOf(13)).not.toBeInTheDocument();
    await pressOnRail("{End}");
    await expect.element(markOf(13)).toBeInTheDocument();
  });
});

describe("変わった所を押して前の文を開く", () => {
  const OLD = "C の2つ目の文です。";
  const open = async () => {
    await openMain();
    await expect.poll(() => marks(AT.c).elements().length).toBe(1);
  };
  const changedParagraph = () => cardAt(AT.c).getByText("C の3つ目の文です。");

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
      singleChain(["用語を含む1つ目の文です。", "用語を含む2つ目の文です。"]),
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
