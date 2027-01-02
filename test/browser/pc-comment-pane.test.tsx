import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, savedTexts } from "./gateway-fake";
import { bodyOf, request } from "./gateway-seed";
import {
  commentPanel,
  commentTool,
  deckOf,
  inView,
  NARROW,
  open,
  resize,
  seedPcServer,
  shownCard,
  sidebar,
  sidebarToggle,
} from "./pc-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const FITS = { width: 1200, height: 900 };
const SQUEEZED = { width: 1100, height: 900 };

beforeEach(seedPcServer);

afterEach(async () => {
  await cleanup();
  queryClient.clear();
  await resize(NARROW);
});

const sidebarPressed = async (pressed: boolean) => {
  await expect
    .element(sidebarToggle())
    .toHaveAttribute("aria-pressed", String(pressed));
};
const box = () => commentPanel().getByRole("textbox", { name: "コメント" });
const rowInSidebar = (n: number) =>
  sidebar().getByRole("button", { name: new RegExp(`^N${String(n)}`, "u") });

describe("幅が足りないときのサイドバーとコメントの欄", () => {
  it("1120px 以上では、サイドバーとコメントの欄を並べて出す", async () => {
    await resize(FITS);
    await open();
    await userEvent.click(commentTool());
    await expect.element(commentPanel()).toBeVisible();
    await expect.element(sidebar()).toBeVisible();
    await sidebarPressed(true);
  });

  it("1120px 未満でコメントの欄を開くとサイドバーは隠れ、欄を閉じると元どおり出る", async () => {
    await resize(SQUEEZED);
    await open();
    await userEvent.click(sidebarToggle());
    await expect.element(sidebar()).toBeVisible();
    await userEvent.click(commentTool());
    await expect.element(commentPanel()).toBeVisible();
    await expect.element(sidebar()).not.toBeInTheDocument();
    await sidebarPressed(false);
    await userEvent.click(
      commentPanel().getByRole("button", { name: "閉じる" }),
    );
    await expect.element(sidebar()).toBeVisible();
    await sidebarPressed(true);
  });

  it("欄を開いたまま 1120px をまたぐと、またいだ先の規則になる", async () => {
    await resize(FITS);
    await open();
    await userEvent.click(commentTool());
    await expect.element(sidebar()).toBeVisible();
    await resize(SQUEEZED);
    await expect.element(sidebar()).not.toBeInTheDocument();
    await expect.element(commentPanel()).toBeVisible();
    await resize(FITS);
    await expect.element(sidebar()).toBeVisible();
  });

  describe("サイドバーを重ねて出す", () => {
    beforeEach(async () => {
      await resize(SQUEEZED);
      await open();
      await userEvent.click(sidebarToggle());
      await userEvent.click(commentTool());
    });

    it("ボタンを押すと、段を押し縮めず、段の左の上に重ねて出る。コメントの欄は開いたまま", async () => {
      const before = deckOf(1).getBoundingClientRect().width;
      await userEvent.click(sidebarToggle());
      await expect.element(sidebar()).toBeVisible();
      expect(getComputedStyle(sidebar().element()).position).toBe("absolute");
      expect(deckOf(1).getBoundingClientRect().width).toBe(before);
      await expect.element(commentPanel()).toBeVisible();
    });

    it("行を選ぶと閉じ、コメントの欄は開いたまま", async () => {
      await userEvent.click(sidebarToggle());
      await userEvent.click(rowInSidebar(3));
      await expect.element(sidebar()).not.toBeInTheDocument();
      await expect.element(commentPanel()).toBeVisible();
      await expect.element(shownCard(3, 1)).toBeInViewport(inView);
    });

    it("セッションを選ぶと閉じる", async () => {
      await userEvent.click(sidebarToggle());
      await userEvent.click(sidebar().getByRole("link", { name: /s2/u }));
      await expect
        .element(page.getByText(bodyOf("action", 7), { exact: true }))
        .toBeInViewport(inView);
      expect(getComputedStyle(sidebar().element()).position).not.toBe(
        "absolute",
      );
    });

    it("Esc で閉じ、コメントの欄は開いたまま", async () => {
      await userEvent.click(sidebarToggle());
      await expect.element(sidebar()).toBeVisible();
      await userEvent.keyboard("{Escape}");
      await expect.element(sidebar()).not.toBeInTheDocument();
      await expect.element(commentPanel()).toBeVisible();
    });

    it("外を押すと閉じる", async () => {
      await userEvent.click(sidebarToggle());
      await expect.element(sidebar()).toBeVisible();
      await userEvent.click(page.getByText("Q1?", { exact: true }));
      await expect.element(sidebar()).not.toBeInTheDocument();
      await expect.element(commentPanel()).toBeVisible();
    });

    it("ボタンをもう一度押すと閉じる", async () => {
      await userEvent.click(sidebarToggle());
      await expect.element(sidebar()).toBeVisible();
      await userEvent.click(sidebarToggle());
      await expect.element(sidebar()).not.toBeInTheDocument();
    });
  });
});

it("コメントの欄を開いてすぐ打った文字が、入力欄に入る", async () => {
  await resize(FITS);
  await open();
  await userEvent.click(commentTool());
  await expect.element(box()).toHaveFocus();
  await userEvent.keyboard("abc");
  await expect.element(box()).toHaveValue("abc");
});

describe("欄を開いたまま行が変わったとき", () => {
  beforeEach(() => {
    fakeState.server.requests = [request(6)];
  });

  it("PageDown と PageUp で、欄が新しい行の、行に宛てたコメントに替わる", async () => {
    await resize(FITS);
    await open();
    await userEvent.click(commentTool());
    await userEvent.click(commentPanel().getByText("N1 Q1?"));
    await userEvent.keyboard("{PageDown}");
    await expect.element(commentPanel().getByText("N2 Q2?")).toBeVisible();
    await userEvent.keyboard("{PageUp}");
    await expect.element(commentPanel().getByText("N1 Q1?")).toBeVisible();
  });

  it("次の行のボタンと、サイドバーの行で、欄が替わる", async () => {
    await resize(FITS);
    await open();
    await userEvent.click(commentTool());
    await userEvent.click(page.getByRole("button", { name: "次の行 N2" }));
    await expect.element(commentPanel().getByText("N2 Q2?")).toBeVisible();
    await userEvent.click(rowInSidebar(3));
    await expect.element(commentPanel().getByText("N3 Q3?")).toBeVisible();
  });

  it("タブの切り替えで、欄が替わる", async () => {
    await resize(FITS);
    await open();
    await userEvent.click(commentTool());
    await userEvent.click(page.getByRole("tab", { name: "お願い" }));
    await expect.element(commentPanel().getByText(/^N6 /u)).toBeVisible();
  });

  it("新しい行が空の行なら、欄を閉じる", async () => {
    fakeState.server.requests = [];
    await resize(FITS);
    await open();
    await userEvent.click(commentTool());
    await userEvent.click(page.getByRole("tab", { name: "お願い" }));
    await expect.element(commentPanel()).not.toBeInTheDocument();
  });

  it("下書きは行ごとに持ち、前の行に戻ると書きかけが戻る", async () => {
    await resize(FITS);
    await open();
    await userEvent.click(commentTool());
    await userEvent.fill(box(), "書きかけです");
    await userEvent.click(rowInSidebar(2));
    await expect.element(commentPanel().getByText("N2 Q2?")).toBeVisible();
    await expect.element(box()).toHaveValue("");
    await userEvent.click(rowInSidebar(1));
    await expect.element(box()).toHaveValue("書きかけです");
  });

  it("欄を閉じて同じ宛先で開き直すと、書きかけが残る", async () => {
    await resize(FITS);
    await open();
    await userEvent.click(commentTool());
    await userEvent.fill(box(), "書きかけです");
    await userEvent.click(
      commentPanel().getByRole("button", { name: "閉じる" }),
    );
    await userEvent.click(commentTool());
    await expect.element(box()).toHaveValue("書きかけです");
  });

  it("送ったコメントの下書きは、前の行に戻っても空", async () => {
    await resize(FITS);
    await open();
    await userEvent.click(commentTool());
    await userEvent.fill(box(), "送る文です");
    await userEvent.click(commentPanel().getByRole("button", { name: "送る" }));
    await vi.waitFor(() => {
      expect(savedTexts(fakeState.server, "action", 1)).toEqual(["送る文です"]);
    });
    await userEvent.click(rowInSidebar(2));
    await userEvent.click(rowInSidebar(1));
    await expect.element(box()).toHaveValue("");
  });

  it("同じ行の中でカードを横に送っても、カードに宛てて開いた欄はそのまま", async () => {
    await resize({ width: 1000, height: 1000 });
    await open();
    await userEvent.click(
      page.getByRole("button", { name: /にコメント/u }).first(),
    );
    await userEvent.click(commentPanel().getByText("N1 c"));
    await userEvent.keyboard("{ArrowRight}");
    await expect
      .element(page.getByRole("slider", { name: "カード" }).first())
      .toHaveAttribute("aria-valuenow", "2");
    await expect.element(commentPanel().getByText("N1 c")).toBeVisible();
  });
});
