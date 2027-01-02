import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent, type Locator } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import type { Part } from "../../shared/model/card";
import { queryClient } from "../../apps/ui/client/src/queries";
import { controlled } from "./body-scroll";
import { cardOf, openCards } from "./card-helpers";
import { servePartVersions } from "./part-versions";
import { openScreen } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

const textOf = (version: number) => `${String(version)}つ目です。`;

// 全画面は Screen が描くので、全画面を見るテストだけが画面全体を描く。
const openWithViewer = async (before: Part[], now: Part[]) => {
  servePartVersions(textOf, before, now);
  await openScreen("/sessions/s1?at=N2");
};
const openLane = async (before: Part[], now: Part[]) => {
  servePartVersions(textOf, before, now);
  await openCards(cardOf(textOf(2)));
};

const button = (name: string) =>
  page.getByRole("button", { name, exact: true });
const viewer = () => page.getByRole("dialog");
const expectOpen = async (toggle: Locator, expanded: boolean) => {
  await expect
    .element(toggle)
    .toHaveAttribute("aria-expanded", String(expanded));
};

const pressMapLink = async (link: Locator) => {
  // 新しいタブを開くと、テストのページが裏に回る。
  link.element().addEventListener("click", (e) => {
    e.preventDefault();
  });
  await userEvent.click(link);
};

const figure = (name: string): Part => ({
  part: "mermaid",
  body: `graph LR\n  A[${name}] --> B[保存]`,
});
const image = (caption: string): Part => ({
  part: "image",
  images: [{ image_id: caption === "前" ? "old" : "now", caption }],
});

interface Kind {
  kind: string;
  part: (name: string) => Part;
  gone: string;
  picture: (inside: Element) => Element | null;
}
const kinds: Kind[] = [
  {
    kind: "画像",
    part: image,
    gone: "画像の部品を外した",
    picture: (inside) => inside.querySelector("figure img"),
  },
  {
    kind: "図",
    part: figure,
    gone: "図の部品を外した",
    picture: (inside) => inside.querySelector(".mermaid > svg"),
  },
];

const pressPicture = async (k: Kind, inside: Element) => {
  await expect.poll(() => k.picture(inside), { timeout: 5000 }).not.toBeNull();
  const picture = k.picture(inside);
  if (picture === null) {
    throw new Error(`${k.kind}が無い`);
  }
  await userEvent.click(picture);
  await expect.element(viewer()).toBeVisible();
};

describe.each(kinds)("変わった$kind", (k) => {
  const changed = async () => {
    await openWithViewer([k.part("前")], [k.part("今")]);
    const toggle = button("前の部品");
    await expectOpen(toggle, false);
    return toggle;
  };

  it("押すと、全画面だけが開き、前の部品は開かない", async () => {
    const toggle = await changed();
    await pressPicture(k, document.body);
    await expectOpen(toggle, false);
  });

  it("前の部品のボタンを押すと、全画面を開かずに前の部品が開き、もう一度押すと閉じる", async () => {
    const toggle = await changed();
    await userEvent.click(toggle);
    await expectOpen(toggle, true);
    await expect
      .poll(() => k.picture(controlled(toggle)), { timeout: 5000 })
      .not.toBeNull();
    expect(viewer().query()).toBeNull();
    await userEvent.click(toggle);
    await expectOpen(toggle, false);
  });

  it("開いた前の部品を押すと、全画面が開き、前の部品は開いたまま", async () => {
    const toggle = await changed();
    await userEvent.click(toggle);
    await pressPicture(k, controlled(toggle));
    await expectOpen(toggle, true);
  });
});

describe.each(kinds)("外した$kind", (k) => {
  it("開いた前の部品を押すと、全画面が開き、前の部品は開いたまま", async () => {
    await openWithViewer([k.part("前")], []);
    const toggle = button(k.gone);
    await userEvent.click(toggle);
    await pressPicture(k, controlled(toggle));
    await expectOpen(toggle, true);
  });
});

describe.each<{ kind: string; part: (name: string) => Part }>([
  {
    kind: "差分",
    part: (name) => ({ part: "diff", file: "a.ts", diff: `+${name}の行` }),
  },
  {
    kind: "数量",
    part: (name) => ({
      part: "quantity",
      view: "bars",
      items: [{ label: `${name}の行`, value: 1 }],
    }),
  },
])("変わった$kind", ({ part }) => {
  // 差分の行は、先頭の + も同じ要素の文字になる。
  const row = (name: string) => page.getByText(`${name}の行`, { exact: false });

  it("部品を押すと前の部品が開き、もう一度押すと閉じる", async () => {
    await openLane([part("前")], [part("今")]);
    const toggle = button("前の部品");
    await userEvent.click(row("今"));
    await expectOpen(toggle, true);
    await expect.element(row("前")).toBeVisible();
    await userEvent.click(row("今"));
    await expectOpen(toggle, false);
  });
});

describe("変わった地図", () => {
  const map = (q: string): Part => ({ part: "map", mode: "place", q });

  it("縦線のボタンを押すと前の部品が開き、地図のリンクを押しても開いたまま", async () => {
    await openLane([map("東京駅")], [map("品川駅")]);
    const toggle = button("前の部品");
    await userEvent.click(toggle);
    await expectOpen(toggle, true);
    await pressMapLink(page.getByRole("link", { name: /Google/u }).first());
    await expectOpen(toggle, true);
  });
});

describe("変わった箇条書き", () => {
  const list = (body: string): Part => ({ part: "text", body });
  // このバージョンの文（servePartVersions の textOf）にも「前の文」のボタンが付くので、後ろの部品のボタンを見る。
  const marks = () => button("前の文");

  it("中のコードをコピーしても、前の文は開かない", async () => {
    const code = "\n\n  ```\n  npm test\n  ```\n";
    await openLane([list(`- 前の項目${code}`)], [list(`- 今の項目${code}`)]);
    await expect.element(marks().nth(1)).toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: /コピー/u }));
    await expectOpen(marks().nth(1), false);
  });

  it("入れ子の箇条書きの開いた前の文を押すと、それだけが閉じ、外側の前の文は開かない", async () => {
    await openLane(
      [list("- 前の外の項目です\n  - 前の中の項目です")],
      [list("- 今の外の項目です\n  - 今の中の項目です")],
    );
    await expect.element(marks().nth(2)).toBeInTheDocument();
    const [outer, inner] = [marks().nth(1), marks().nth(2)];
    await userEvent.click(page.getByText("今の中の項目です"));
    await expectOpen(inner, true);
    await expectOpen(outer, false);
    await userEvent.click(controlled(inner));
    await expectOpen(inner, false);
    await expectOpen(outer, false);
  });
});

describe("外した地図", () => {
  it("開いた前の部品のリンクを押しても、前の部品は開いたまま", async () => {
    await openLane([{ part: "map", mode: "place", q: "東京駅" }], []);
    const toggle = button("地図の部品を外した");
    await userEvent.click(toggle);
    await pressMapLink(page.getByRole("link", { name: /Google/u }));
    await expectOpen(toggle, true);
  });
});
