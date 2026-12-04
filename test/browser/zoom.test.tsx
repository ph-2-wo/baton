import { afterEach, describe, expect, it, vi } from "vitest";
import { type Locator, page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import type { Part } from "../../shared/model/card";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, newServer } from "./gateway-fake";
import { action, card } from "./gateway-seed";
import { IN_VIEW } from "./lane-helpers";
import { openScreen, rail } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

// WIDE_FIGURE の flowchart に node を6つ並べるのは、描いた svg をカードの幅より広くするため。
const WIDE_FIGURE = `graph LR\n  ${["あ", "い", "う", "え", "お", "か"].map((c) => `${c}["${c}の長い名前の箱です"]`).join(" --> ")}`;
const image = (...captions: (string | undefined)[]): Part => ({
  part: "image",
  images: captions.map((caption, i) =>
    caption === undefined
      ? { image_id: `img${String(i + 1)}` }
      : { image_id: `img${String(i + 1)}`, caption },
  ),
});

// apps/ui/src が書き換えた source_url は、同じ origin の /images/relay/... のパスになる。
// ここでは、その代わりに、読み込める SVG の data: URL を置く。
const SOURCE_URL = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>')}`;

const serve = (
  parts: Part[],
  options: Parameters<typeof newServer>[0] = {},
) => {
  fakeState.server = newServer({
    actions: [action(9, { cards: [card("action", 9, parts)] }), action(10)],
    ...options,
  });
};

const viewer = () => page.getByRole("dialog");
const inViewer = (name: string) =>
  viewer().getByRole("img", { name, exact: true });

// PhotoSwipe の close は開く途中（isOpening）では何もしないので、閉じるまで押し直す。
const closeViewer = () =>
  vi.waitFor(
    async () => {
      if (viewer().query() !== null) {
        await userEvent.click(viewer().getByRole("button", { name: "Close" }));
      }
      expect(viewer().query()).toBeNull();
    },
    { timeout: 10_000 },
  );

// 全画面の背景は accessible name の無い要素なので、role="dialog" の要素の子のうち、画像を含まない方を取る。
const backdropOpacity = (picture: string) => {
  const root = viewer().element();
  const inside = inViewer(picture).element();
  const backdrop = [...root.children].find((child) => !child.contains(inside));
  if (backdrop === undefined) {
    throw new Error("全画面に背景の要素が無い");
  }
  return Number(getComputedStyle(backdrop).opacity);
};

const diagramNear = (hint: Locator) => {
  const svg = hint.element().parentElement?.querySelector("svg");
  if (svg === null || svg === undefined) {
    throw new TypeError("図の svg が無い");
  }
  return svg;
};
const imgOf = (picture: Locator) => {
  const el = picture.element();
  if (!(el instanceof HTMLImageElement)) {
    throw new TypeError("img でない");
  }
  return el;
};

describe("図の全画面", () => {
  const openFigure = async (name = "図") => {
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(page.getByRole("button", { name: "図を拡大" }));
    await expect.element(inViewer(name)).toBeVisible();
  };

  it("図の拡大のボタンを押すと、図が全画面で開く", async () => {
    serve([{ part: "mermaid", body: "graph TD\n  A --> B" }]);
    await openFigure();
    await expect.element(viewer()).toBeVisible();
  });

  it("図は、図の元の大きさ（viewBox の幅）の画像で開く", async () => {
    serve([{ part: "mermaid", body: WIDE_FIGURE }]);
    await openScreen("/sessions/s1?at=N9");
    const hint = page.getByRole("button", { name: "図を拡大" });
    await expect.element(hint).toBeVisible();
    const svg = diagramNear(hint);
    const { width } = svg.viewBox.baseVal;
    expect(svg.clientWidth).toBeLessThan(width - 2);
    await userEvent.click(hint);
    await expect.element(inViewer("図")).toBeVisible();
    expect(
      Math.abs(imgOf(inViewer("図")).naturalWidth - width),
    ).toBeLessThanOrEqual(1);
  });

  it("図の文字に <br> があっても、全画面の画像が読み込める", async () => {
    serve([
      { part: "mermaid", body: 'graph TD\n  A["上の行<br>下の行"] --> B' },
    ]);
    await openFigure();
    await expect
      .poll(() => imgOf(inViewer("図")).naturalWidth)
      .toBeGreaterThan(0);
  });

  it("図には地の色を付けて開き、画像には付けない", async () => {
    serve([
      { part: "mermaid", body: "graph TD\n  A --> B" },
      image("夕焼けの写真"),
    ]);
    await openFigure();
    const figureBackground = getComputedStyle(
      inViewer("図").element(),
    ).backgroundColor;
    await closeViewer();
    await userEvent.click(page.getByRole("img", { name: "夕焼けの写真" }));
    await expect.element(inViewer("夕焼けの写真")).toBeVisible();
    expect(
      getComputedStyle(inViewer("夕焼けの写真").element()).backgroundColor,
    ).not.toBe(figureBackground);
  });
});

describe("全画面の背景", () => {
  it("不透明で、後ろの画面を見せない", async () => {
    serve([image("夕焼けの写真")]);
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(page.getByRole("img", { name: "夕焼けの写真" }));
    await expect.element(inViewer("夕焼けの写真")).toBeVisible();
    await expect.poll(() => backdropOpacity("夕焼けの写真")).toBe(1);
  });
});

describe("画像の全画面", () => {
  it("画像を押すと全画面で開き、全画面の画像には caption を名前に付ける。caption が無い画像には、部品の中の何枚目かを付ける", async () => {
    serve([image("夕焼けの写真", undefined)]);
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(page.getByRole("img", { name: "画像 2" }));
    await expect.element(inViewer("画像 2")).toBeInViewport(IN_VIEW);
    await expect
      .element(viewer().getByText("2 / 2", { exact: true }))
      .toBeVisible();
    await closeViewer();
    await userEvent.click(page.getByRole("img", { name: "夕焼けの写真" }));
    await expect.element(inViewer("夕焼けの写真")).toBeInViewport(IN_VIEW);
  });

  it("外部の画像（source_url）は、その URL で描き、image_id の画像と同じ全画面で開く", async () => {
    serve([
      {
        part: "image",
        images: [{ source_url: SOURCE_URL, caption: "外の写真" }],
      },
    ]);
    await openScreen("/sessions/s1?at=N9");
    const picture = page.getByRole("img", { name: "外の写真" });
    await expect.element(picture).toHaveAttribute("src", SOURCE_URL);
    await userEvent.click(picture);
    await expect.element(inViewer("外の写真")).toBeInViewport(IN_VIEW);
  });

  it("同じ部品の画像が複数あるとき、押した画像から開く", async () => {
    serve([image(undefined, undefined, undefined)]);
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(page.getByRole("img", { name: "画像 3" }));
    await expect.element(inViewer("画像 3")).toBeInViewport(IN_VIEW);
    await expect
      .element(viewer().getByText("3 / 3", { exact: true }))
      .toBeVisible();
  });

  it("読めない画像は、全画面の並びに入れない", async () => {
    serve([image(undefined, undefined, undefined)], { brokenImages: ["img2"] });
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(page.getByRole("img", { name: "画像 3" }));
    await expect.element(inViewer("画像 3")).toBeInViewport(IN_VIEW);
    await expect
      .element(viewer().getByText("2 / 2", { exact: true }))
      .toBeVisible();
  });

  it("読めない画像を押しても開かず、続けて読める画像を押すと、その画像で開く", async () => {
    serve([image(undefined, undefined, undefined)], { brokenImages: ["img1"] });
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(page.getByRole("img", { name: "画像 1" }));
    await userEvent.click(page.getByRole("img", { name: "画像 3" }));
    await expect.element(inViewer("画像 3")).toBeInViewport(IN_VIEW);
    await expect
      .element(viewer().getByText("2 / 2", { exact: true }))
      .toBeVisible();
  });

  it("開いている途中にもう一度押しても、全画面は1つしか開かない", async () => {
    serve([image("夕焼けの写真")]);
    await openScreen("/sessions/s1?at=N9");
    const picture = imgOf(page.getByRole("img", { name: "夕焼けの写真" }));
    // 開く処理は画像の大きさを測り終えてから走るので、測っている間に続けて押す。
    picture.click();
    picture.click();
    await expect.element(inViewer("夕焼けの写真")).toBeInViewport(IN_VIEW);
    expect(viewer().elements()).toHaveLength(1);
  });
});

describe("全画面が開いているあいだの PageDown", () => {
  it("行を送らない。全画面を閉じると、また送る", async () => {
    serve([image("夕焼けの写真")]);
    await openScreen("/sessions/s1?at=N9");
    await userEvent.click(page.getByRole("img", { name: "夕焼けの写真" }));
    await expect.element(inViewer("夕焼けの写真")).toBeInViewport(IN_VIEW);
    await userEvent.keyboard("{PageDown}");
    await closeViewer();
    await expect
      .element(rail())
      .toHaveAttribute("aria-valuetext", "N9 Action 9");
    // 全画面の DOM は、閉じたときすぐ消える。
    // usePageKeys が、閉じた状態の keydown の listener を付け直すのは、その後の描画の後。
    // 閉じたことを示す要素は無い。
    await vi.waitFor(async () => {
      if (rail().element().getAttribute("aria-valuetext") === "N9 Action 9") {
        await userEvent.keyboard("{PageDown}");
      }
      expect(rail().element().getAttribute("aria-valuetext")).toBe(
        "N10 Action 10",
      );
    });
  });
});
