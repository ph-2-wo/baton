import { useMemo, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
  GlossaryContext,
  useTermPlan,
} from "../../apps/ui/client/src/Glossary";
import { Markdown } from "../../apps/ui/client/src/Markdown";
import "../../apps/ui/client/src/styles.css";
import { term } from "./gateway-seed";

const WORD = "用語";

function Body({ source }: { source: string }) {
  const [marks = []] = useTermPlan([source]);
  return <Markdown source={source} marks={marks} />;
}

// tabIndex を付けるのは、mark() で押した Space キーでスクロールしていないことを、scroller() で押した Space キーと比べて確かめるため。
function Parent({ source }: { source: string }) {
  const [opened, setOpened] = useState<string[]>([]);
  const value = useMemo(
    () => ({
      terms: new Map([[WORD, [term(1, WORD, "説明")]]]),
      open: (w: string) => {
        setOpened((o) => [...o, w]);
      },
    }),
    [],
  );
  return (
    <GlossaryContext value={value}>
      <div
        data-testid="scroller"
        tabIndex={-1}
        style={{ height: 60, overflowY: "auto" }}
      >
        <div className="md">
          <Body source={source} />
        </div>
        <div style={{ height: 600 }} />
      </div>
      <p>開いた語: {opened.join("・") || "なし"}</p>
    </GlossaryContext>
  );
}

const mark = () => page.getByRole("button", { name: WORD, exact: true });
const scroller = () => page.getByTestId("scroller").element() as HTMLElement;

async function spaceUntilScrollEnds() {
  const ended = new Promise<void>((resolve) => {
    scroller().addEventListener(
      "scrollend",
      () => {
        resolve();
      },
      { once: true },
    );
  });
  await userEvent.keyboard(" ");
  await ended;
}

async function show(source = `この文には${WORD}が入っています。`) {
  await render(<Parent source={source} />);
  await expect.element(mark()).toBeVisible();
}

afterEach(() => {
  getSelection()?.removeAllRanges();
});

describe("用語集の印", () => {
  it("用語集の言葉だけが印になり、ほかの文字は印にならない", async () => {
    await show();
    await expect.poll(() => page.getByRole("button").elements().length).toBe(1);
    await expect.element(page.getByText(/が入っています。/u)).toBeVisible();
  });

  it("印は下線が付き、ふつうの文字には付かない", async () => {
    await show();
    await expect
      .poll(() => getComputedStyle(mark().element()).textDecorationLine)
      .toContain("underline");
    const plain = page.getByText(/この文には/u);
    expect(getComputedStyle(plain.element()).textDecorationLine).not.toContain(
      "underline",
    );
  });

  it("印を押すと、その言葉の説明を開く", async () => {
    await show();
    await userEvent.click(mark());
    await expect.element(page.getByText("開いた語: 用語")).toBeVisible();
  });

  it("印にフォーカスを置いて Enter を押すと、開く", async () => {
    await show();
    mark().element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("開いた語: 用語")).toBeVisible();
  });

  it("印にフォーカスを置いて Space を押すと、開き、本文はスクロールしない", async () => {
    await show();
    mark().element().focus();
    await userEvent.keyboard(" ");
    await expect.element(page.getByText("開いた語: 用語")).toBeVisible();
    // Space キーでのスクロールは、押した後に少しずつ動くので、mark() での Space の後に止まっていることは、すぐには確かめられない。
    // mark() での Space がスクロールしていれば、first はその分を含み、2回目の動きの2倍ほどになる。
    // ピクセルの端数は一致しないことがあるので、2回目の動きが first の 9 割以上あることで見る。
    scroller().focus();
    await spaceUntilScrollEnds();
    const first = scroller().scrollTop;
    await spaceUntilScrollEnds();
    expect(first).toBeGreaterThan(0);
    expect(scroller().scrollTop - first).toBeGreaterThanOrEqual(first * 0.9);
  });

  it("ほかのキーを押しても、開かない", async () => {
    await show();
    mark().element().focus();
    await userEvent.keyboard("a");
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByText("開いた語: なし")).toBeVisible();
  });

  it("Tab で印に入れる", async () => {
    await show();
    await userEvent.tab();
    await expect.element(mark()).toHaveFocus();
  });

  it("Tab で入って Enter を押すと、開く", async () => {
    await show();
    await userEvent.tab();
    await expect.element(mark()).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("開いた語: 用語")).toBeVisible();
  });
});
