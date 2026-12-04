// 画像を /__slow-image から読むのは、画像の load を、toggle の aria-controls が指す要素の高さを測った後にするため。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent, type Locator } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import type { CardHistory } from "../../shared/model/responses";
import type { Part } from "../../shared/model/card";
import { queryClient } from "../../apps/ui/client/src/queries";
import { fakeState, newServer, seedHistory } from "./gateway-fake";
import { action, chainOf } from "./gateway-seed";
import { cardOf, openCards } from "./card-helpers";
import {
  bodyOf,
  controlled,
  paragraphs,
  pressedOf,
  scrollBodyToEnd,
  spanInBody,
} from "./body-scroll";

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

// 段落を先に足すのは、本文を縦にスクロールできる高さにするため。
const lead = `${paragraphs("前置き", 30)}\n\n`;
const textOf = (version: number) => `${lead}G 第${String(version)}版の文です。`;

const contentOf = (h: CardHistory, version: number) => {
  const found = h.contents.find((k) =>
    k.content.parts.some(
      (p) => p.part === "text" && p.body === textOf(version),
    ),
  );
  if (found === undefined) {
    throw new Error(`A${String(version)} の中身が無い`);
  }
  return found.content;
};

const serveChain = (before: Part[], now: Part[]) => {
  const chain = chainOf("action", {
    seqs: [1, 2],
    versions: [
      [{ key: "c", body: textOf(1) }],
      [{ key: "c", body: textOf(2) }],
    ],
    seenThrough: 1,
    comparedWith: 1,
    changedSinceSeen: ["c"],
    changed: ["c"],
  });
  contentOf(chain.history, 1).parts.push(...before);
  contentOf(chain.history, 2).parts.push(...now);
  for (const c of chain.fields.cards) {
    if (c.content === undefined) {
      throw new Error("今の版のカードに中身が無い");
    }
    c.content.parts.push(...now);
    c.parts.push(...now.map((p) => p.part));
  }
  fakeState.server = newServer({ actions: [action(2, chain.fields)] });
  seedHistory(fakeState.server, "action", 2, chain.history);
};

// figure が node の id を name と番号だけにするのは、render する前に出す .mermaid の pre を低く、render した図を高くするため。
const figure = (n: number, name = "n"): Part => ({
  part: "mermaid",
  body: `graph TD\n  ${Array.from({ length: n }, (_, i) => `${name}${String(i)}`).join("-->")}`,
});

// slowImage を呼ぶたびに URL を変えるのは、ブラウザの HTTP cache にある画像を使わせないため。
let served = 0;
const slowImage = (w: number, h: number, ms = 800): Part => ({
  part: "image",
  images: [
    {
      source_url: `/__slow-image?w=${String(w)}&h=${String(h)}&ms=${String(ms)}&n=${String(++served)}`,
      caption: "遅い画像",
    },
  ],
});

const imageKind = {
  kind: "画像",
  low: () => slowImage(400, 200),
  tall: () => slowImage(400, 4000),
  label: "画像の部品を外した",
  now: () => slowImage(400, 100, 0),
  drawn: (el: Element) =>
    [...el.querySelectorAll("img")].some(
      (img) => img.complete && img.naturalHeight > 0,
    ),
};
type Kind = typeof imageKind;
const kinds: Kind[] = [
  {
    kind: "図",
    low: () => figure(2),
    tall: () => figure(16),
    label: "図の部品を外した",
    now: () => figure(2, "m"),
    drawn: (el) => el.querySelector(".mermaid svg") !== null,
  },
  imageKind,
];

interface Opened {
  toggle: Locator;
  pressed: Element;
}

const openAtEnd = async (
  toggle: Locator,
  pressed: Element,
): Promise<Opened> => {
  scrollBodyToEnd(toggle);
  await userEvent.click(toggle);
  await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
  return { toggle, pressed };
};

const openGone = async (k: Pick<Kind, "label">, part: Part) => {
  serveChain([part], []);
  await openCards(cardOf("G 第2版の文です。"));
  const toggle = page.getByRole("button", { name: k.label, exact: true });
  return openAtEnd(toggle, toggle.element());
};

const openChanged = async (k: Pick<Kind, "now" | "drawn">, part: Part) => {
  serveChain([part], [k.now()]);
  await openCards(cardOf("G 第2版の文です。"));
  const toggle = page.getByRole("button", { name: "前の部品", exact: true });
  scrollBodyToEnd(toggle);
  await expect
    .poll(() => k.drawn(pressedOf(toggle)), { timeout: 5000 })
    .toBe(true);
  return openAtEnd(toggle, pressedOf(toggle));
};

const cases = [
  { where: "外した部品の跡", open: openGone },
  { where: "変わった部品", open: openChanged },
].flatMap((t) => kinds.map((k) => ({ ...t, ...k })));

// 中身の render を待つのは、高さが伸びる前に spanInBody で確かめると、scrollTop を直す前でも通るため。
const drawnInBox = async (toggle: Locator, k: Pick<Kind, "drawn">) => {
  await expect
    .poll(() => k.drawn(controlled(toggle)), { timeout: 5000 })
    .toBe(true);
};

// HTML の update the rendering では、requestAnimationFrame の callback が ResizeObserver の通知より先に走る。
// そのため2回待てば、通知が届いた後になる。
const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });
const afterFrames = async () => {
  await nextFrame();
  await nextFrame();
};

describe("開いた後に背が伸びる箱を、本文の末尾で開く", () => {
  it.each(cases)(
    "$where で開いた$kind の箱が開いた後に伸びても、箱の下端が見える所まで本文を送り直す",
    async ({ open, low, ...k }) => {
      const { toggle } = await open(k, low());
      await drawnInBox(toggle, k);
      await expect
        .poll(() => spanInBody(controlled(toggle)))
        .toMatchObject({ topInside: true, bottomInside: true });
    },
  );

  it.each(cases)(
    "$where で開いた$kind の箱が伸びて本文より高くなったら、押した所が本文の上端に残る所で止める",
    async ({ open, tall, ...k }) => {
      const { toggle, pressed } = await open(k, tall());
      await drawnInBox(toggle, k);
      await expect
        .poll(() => spanInBody(pressed))
        .toMatchObject({ topInside: true, topAtBodyTop: true });
    },
  );

  // 3つの操作をどれも合成したイベントの dispatchEvent で出すのは、userEvent には TouchEvent を出す関数が無いため。
  it.each([
    { by: "指かマウスを置く", event: () => new PointerEvent("pointerdown") },
    { by: "ホイールを回す", event: () => new WheelEvent("wheel") },
    {
      by: "キーを押す",
      event: () => new KeyboardEvent("keydown", { key: "ArrowUp" }),
    },
  ])(
    "伸びる前に本文で $by と、その後に箱が伸びても送り直さない",
    async ({ event }) => {
      const { toggle } = await openGone(imageKind, imageKind.low());
      const body = bodyOf(toggle.element());
      const at = body.scrollTop;
      body.dispatchEvent(event());
      await drawnInBox(toggle, imageKind);
      await afterFrames();
      expect(body.scrollTop).toBe(at);
      expect(spanInBody(controlled(toggle)).bottomInside).toBe(false);
    },
  );
});
