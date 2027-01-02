import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { cardOf } from "./card-helpers";
import {
  fakeState,
  holdWrites,
  newServer,
  savedExamples,
  savedTexts,
  seedEarlier,
} from "./gateway-fake";
import {
  GRID_WINDOW,
  NARROW,
  resize,
  sidebar,
  sidebarToggle,
} from "./pc-helpers";
import { chainOf, request } from "./gateway-seed";
import { openScreen } from "./screen-helpers";
import {
  cardB,
  cardC,
  clockOf,
  comparedWith,
  mainChain,
  headText,
  moveTo,
  NOW,
  serveMain,
  versionPane,
  viewButton,
} from "./version-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

beforeEach(async () => {
  await resize(NARROW);
  serveMain();
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

const view = async (n: number) => {
  await userEvent.click(clockOf(cardC()));
  await userEvent.click(viewButton(n));
};
const PAST = `${NOW.replace("N4", "N3")}&version=N3`;

describe("前のバージョンの番号の URL", () => {
  it("at が前のバージョンの番号なら、今のバージョンを開く", async () => {
    await openScreen("/sessions/s1?at=N3");
    await expect.element(headText("今の題")).toBeVisible();
    await expect.element(comparedWith("N3")).toBeVisible();
  });

  it("version があれば、そのバージョンを開き、別のバージョンを選ぶと URL から消す", async () => {
    const router = await openScreen(PAST);
    await expect.element(headText("2つ目の題")).toBeVisible();
    await view(1);
    await expect.element(headText("1つ目の題")).toBeVisible();
    await vi.waitFor(() => {
      expect(router.state.location.search).toBe("?at=N4");
    });
  });

  it("別の行へ移ると、version を URL から消す", async () => {
    const router = await openScreen(PAST);
    await expect.element(headText("2つ目の題")).toBeVisible();
    await userEvent.keyboard("{PageUp}");
    await vi.waitFor(() => {
      expect(router.state.location.search).toBe("?at=N2");
    });
  });

  it("開くバージョンを読んでいるあいだは読み込み中の印を、読めなければそのことを出し、時計のボタンから今のバージョンへ戻れる", async () => {
    const release = holdWrites(fakeState.server, ["loadEarlierVersions"]);
    fakeState.server.failing.add("loadEarlierVersions");
    await openScreen(PAST);
    await expect
      .element(
        page.getByRole("article").getByRole("img", { name: "読み込み中" }),
      )
      .toBeVisible();
    release();
    await expect
      .element(page.getByText("読み込めませんでした"), { timeout: 5000 })
      .toBeVisible();
    await userEvent.click(clockOf(page.getByRole("article").last()));
    await userEvent.click(viewButton(3));
    await expect.element(headText("今の題")).toBeVisible();
  });
});

describe("前のバージョンへのコメント", () => {
  const sheet = () => page.getByRole("dialog", { name: "コメント" });
  const written = (text: string) =>
    sheet().getByRole("button").filter({ hasText: text });
  const write = async (text: string) => {
    await userEvent.fill(sheet().getByRole("textbox"), text);
    await userEvent.click(sheet().getByRole("button", { name: "送る" }));
    await expect.element(written(text)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet()).not.toBeInTheDocument();
  };
  const commentOn = (heading: string) =>
    page.getByRole("button", { name: `${heading}にコメント` });

  it("見ているバージョンに付き、宛先にその番号を出す。中身が変わったカードへのものは、今のバージョンに出さない", async () => {
    await openScreen(NOW);
    await view(2);
    await userEvent.click(commentOn("C 見出し"));
    await expect
      .element(sheet().getByText("N3 C 見出し", { exact: true }))
      .toBeVisible();
    await write("前の C へ");
    expect(savedTexts(fakeState.server, "action", 3)).toEqual(["前の C へ"]);
    expect(savedTexts(fakeState.server, "action", 4)).toEqual([]);
    await view(3);
    await expect.element(headText("今の題")).toBeVisible();
    await userEvent.click(commentOn("C 見出し"));
    await expect.element(sheet()).toBeVisible();
    await expect.element(written("前の C へ")).not.toBeInTheDocument();
  });

  it("今も同じ中身のカードへのものは、今のバージョンにも出す", async () => {
    await openScreen(NOW);
    await view(2);
    await moveTo(cardB(), "{ArrowLeft}");
    await userEvent.click(commentOn("B 見出し2"));
    await write("B へ");
    await view(3);
    await expect.element(headText("今の題")).toBeVisible();
    await userEvent.click(commentOn("B 見出し2"));
    await expect.element(written("B へ")).toBeVisible();
  });
});

describe("依頼の前のバージョン", () => {
  it("アクションと同じに、そのバージョンの題とカードになり、「やった」は押せず、コメントはそのバージョンに付く", async () => {
    const { fields, earlier } = chainOf("request", {
      seqs: [5, 6],
      versions: [
        [{ key: "how", body: "前の手順です。", title: "手順" }],
        [{ key: "how", body: "今の手順です。", title: "手順" }],
      ],
      comparedWith: 5,
      changedSinceSeen: ["how"],
    });
    fakeState.server = newServer({ requests: [request(6, fields)] });
    seedEarlier(fakeState.server, "request", 6, earlier);
    await openScreen("/sessions/s1?tab=requests&at=N6");
    await userEvent.click(clockOf(cardOf("今の手順です。")));
    await userEvent.click(
      page.getByRole("button", { name: /^バージョン1（N5）(?!と比べる)/u }),
    );
    await expect.element(headText("Request 5")).toBeVisible();
    await expect.element(page.getByText("前の手順です。")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "やった" }))
      .toBeDisabled();
    await userEvent.click(page.getByRole("button", { name: "手順にコメント" }));
    const sheet = page.getByRole("dialog", { name: "コメント" });
    await userEvent.fill(sheet.getByRole("textbox"), "前の手順へ");
    await userEvent.click(sheet.getByRole("button", { name: "送る" }));
    await vi.waitFor(() => {
      expect(savedTexts(fakeState.server, "request", 5)).toEqual([
        "前の手順へ",
      ]);
    });
  });
});

describe("前のバージョンの良い例の星", () => {
  it("押すと、見ているバージョンに付く", async () => {
    await openScreen(NOW);
    await view(2);
    await userEvent.click(page.getByRole("button", { name: "良い例にする" }));
    await expect
      .element(page.getByRole("button", { name: "良い例から外す" }))
      .toBeVisible();
    expect(savedExamples(fakeState.server)).toEqual(["s1 action 3"]);
  });
});

describe("選択肢の変化", () => {
  it("相手に無かった選択肢に印を付け、無くなった選択肢は、押すと名前を出す", async () => {
    const { fields, earlier } = mainChain();
    serveMain({
      fields,
      earlier: earlier.map((v) =>
        v.item_kind === "action"
          ? {
              ...v,
              choices: v.choices.map((ch) => ({ ...ch, label: "前の選択肢" })),
            }
          : v,
      ),
    });
    await openScreen(NOW);
    const gone = page.getByRole("button", { name: "無くなった選択肢（1）" });
    await expect.element(gone).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(gone);
    await expect.element(gone).toHaveAttribute("aria-expanded", "true");
    await expect
      .element(cardOf("A4 を進める").getByText("前の選択肢"))
      .toBeVisible();
  });
});

describe("840px 以上のバージョンの一覧", () => {
  const open = async () => {
    await resize(GRID_WINDOW);
    await openScreen(NOW, [], sidebarToggle());
    await userEvent.click(clockOf(cardC()));
    await expect.element(versionPane()).toBeVisible();
  };

  it("右の欄に出て、バージョンを選んでも閉じない", async () => {
    await open();
    await userEvent.click(viewButton(1));
    await expect.element(page.getByText("C の1つ目の文です。")).toBeVisible();
    await expect.element(versionPane()).toBeVisible();
    await expect.element(viewButton(1)).toHaveAttribute("aria-current", "true");
    await userEvent.click(viewButton(3));
    await expect.element(page.getByText("C の3つ目の文です。")).toBeVisible();
  });

  it("カードのコメントのボタンを押すとコメントの欄に、時計のボタンを押すとまたバージョンの一覧に替わる", async () => {
    await open();
    const comments = page.getByRole("complementary", { name: "コメント" });
    await userEvent.click(
      cardC().getByRole("button", { name: "C 見出しにコメント" }),
    );
    await expect.element(comments).toBeVisible();
    await expect.element(versionPane()).not.toBeInTheDocument();
    await userEvent.click(clockOf(cardB()));
    await expect.element(versionPane()).toBeVisible();
    await expect.element(comments).not.toBeInTheDocument();
  });

  it("良い例の一覧を開くと、バージョンの一覧は閉じる", async () => {
    await open();
    await userEvent.click(
      sidebar().getByRole("button", { name: "良い例の一覧" }),
    );
    await expect
      .element(page.getByRole("complementary", { name: "良い例" }))
      .toBeVisible();
    await expect.element(versionPane()).not.toBeInTheDocument();
  });

  it("開いたまま別の行へ移ると、その行のバージョンの一覧になる", async () => {
    await open();
    await userEvent.keyboard("{PageUp}");
    await expect.element(versionPane().getByText("N2 Q2?")).toBeVisible();
    await expect.element(versionPane().getByRole("listitem")).toHaveLength(1);
  });
});
