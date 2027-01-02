import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { cardOf } from "./card-helpers";
import { fakeState, holdWrites, newServer, seedEarlier } from "./gateway-fake";
import { action, chainOf, request, sessionRow } from "./gateway-seed";
import { NARROW, resize } from "./pc-helpers";
import { moreButton, openScreen, returnToPage } from "./screen-helpers";
import {
  A_TEXT,
  cardB,
  cardC,
  changedMark,
  clockOf,
  compareButton,
  comparedWith,
  headText,
  mainChain,
  moveTo,
  NOW,
  olderMark,
  serveMain,
  versionDialog,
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

const rows = () => versionDialog().getByRole("listitem");
const openSheet = async (card = cardC()) => {
  await userEvent.click(clockOf(card));
  await expect.element(versionDialog()).toBeVisible();
};
const view = async (n: number, card = cardC()) => {
  await openSheet(card);
  await userEvent.click(viewButton(n));
};
const compare = async (n: number, card = cardC()) => {
  await openSheet(card);
  await userEvent.click(compareButton(n));
};
const comparing = () => page.getByRole("img", { name: /と比べている$/u });

describe("バージョンの一覧", () => {
  it("カードの時計のボタンを押すと、上にそのカードの見出しを出し、番号・題・日時を新しい順に並べる", async () => {
    await openScreen(NOW);
    await openSheet();
    await expect
      .element(versionDialog().getByText("N4 C 見出し", { exact: true }))
      .toBeVisible();
    await expect.element(rows()).toHaveLength(3);
    await expect
      .element(rows().nth(0))
      .toHaveTextContent("N4今の題2026-11-16 10:04");
    await expect
      .element(rows().nth(1))
      .toHaveTextContent("N32つ目の題2026-11-16 10:03");
    await expect
      .element(rows().nth(2))
      .toHaveTextContent("N11つ目の題2026-11-16 10:01");
  });

  it("見ているバージョンと、比べている相手を示す。比べるボタンは、見ているバージョンより古い行にだけある", async () => {
    await openScreen(NOW);
    await openSheet();
    await expect.element(viewButton(3)).toHaveAttribute("aria-current", "true");
    await expect
      .element(viewButton(2))
      .toHaveAttribute("aria-current", "false");
    await expect
      .element(compareButton(2))
      .toHaveAttribute("aria-pressed", "true");
    await expect
      .element(compareButton(1))
      .toHaveAttribute("aria-pressed", "false");
    await expect.element(compareButton(3)).not.toBeInTheDocument();
  });

  it("開いたカードが1つ前のバージョンから変わったバージョンと、そのカードが無いバージョンを示す", async () => {
    await openScreen(NOW);
    await moveTo(cardB(), "{ArrowLeft}");
    await openSheet(cardB());
    await expect.element(viewButton(2, "、このカードが変わった")).toBeVisible();
    await expect.element(viewButton(1, "")).toBeVisible();
    await expect.element(viewButton(3, "")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await moveTo(cardOf("D を足した文です。"), "{End}{ArrowLeft}");
    await openSheet(cardOf("D を足した文です。"));
    await expect.element(viewButton(3, "、このカードが変わった")).toBeVisible();
    await expect.element(viewButton(2, "、このカードは無い")).toBeVisible();
    await expect.element(viewButton(1, "、このカードは無い")).toBeVisible();
  });

  // 問いはバージョン 2 で、選択肢はバージョン 3 で変わる。
  it("選択肢のカードから開くと、問いを上に出し、行を押した先でカードが変わっているバージョンだけを示す", async () => {
    const same = [
      {
        key: "ok",
        label: "進める",
        kind: "approved" as const,
        reason: null,
        recommended: false,
      },
    ];
    const { fields, earlier } = mainChain();
    serveMain({
      fields,
      earlier: earlier.map((v) =>
        v.item_kind === "action" ? { ...v, choices: same } : v,
      ),
    });
    const stops = page.getByRole("slider", { name: "カード" }).nth(1);
    await openScreen(NOW);
    await moveTo(cardOf("A4 を進める"), "{End}");
    await expect
      .element(stops)
      .toHaveAttribute("aria-valuetext", "5 / 5（変わった）");
    await openSheet(cardOf("A4 を進める"));
    await expect
      .element(versionDialog().getByText("N4 今の問い？", { exact: true }))
      .toBeVisible();
    await expect.element(viewButton(3, "、このカードが変わった")).toBeVisible();
    await expect.element(viewButton(1, "")).toBeVisible();
    await userEvent.click(viewButton(2, ""));
    await expect.element(headText("2つ目の題")).toBeVisible();
    await expect.element(stops).toHaveAttribute("aria-valuetext", "5 / 5");
  });

  it("開いた外したカードにも時計のボタンがあり、外したカードがあるバージョンを選べる", async () => {
    await openScreen(NOW);
    await userEvent.click(
      page.getByRole("button", { name: "X 見出し（N4 で外した）" }),
    );
    await openSheet(cardOf("X の2つ目の文です。"));
    await expect
      .element(versionDialog().getByText("N4 X 見出し", { exact: true }))
      .toBeVisible();
    await expect.element(viewButton(3, "、このカードは無い")).toBeVisible();
    await userEvent.click(viewButton(1));
    await expect
      .element(page.getByText("X の1つ目の文です。"))
      .toBeInViewport({ ratio: 0.5 });
  });

  it("前のバージョンを読んでいるあいだは、今のバージョンの行と、読み込み中の印を出す", async () => {
    const release = holdWrites(fakeState.server, ["loadEarlierVersions"]);
    await openScreen(NOW);
    await openSheet();
    await expect.element(rows()).toHaveLength(1);
    await expect
      .element(versionDialog().getByRole("img", { name: "読み込み中" }))
      .toBeVisible();
    release();
    await expect.element(rows()).toHaveLength(3);
  });

  it("前のバージョンを読めなかったときは、そのことを出し、開き直すと読み直す", async () => {
    fakeState.server.failing.add("loadEarlierVersions");
    await openScreen(NOW);
    await openSheet();
    await expect
      .element(versionDialog().getByText("読み込めませんでした"), {
        timeout: 5000,
      })
      .toBeVisible();
    fakeState.server.failing.clear();
    await userEvent.keyboard("{Escape}");
    await openSheet();
    await expect.element(rows()).toHaveLength(3);
  });

  it("前のバージョンがもう無いときは、もう無いことを出す", async () => {
    fakeState.server.earlier.clear();
    await openScreen(NOW);
    await openSheet();
    await expect
      .element(versionDialog().getByText("前のバージョンは、もうありません"), {
        timeout: 5000,
      })
      .toBeVisible();
  });
});

describe("バージョンを見る", () => {
  it("行を押すと、シートが閉じ、問い・カード・選択肢がそのバージョンになって、1つ前のバージョンと比べる", async () => {
    await openScreen(NOW);
    await view(2);
    await expect.element(versionDialog()).not.toBeInTheDocument();
    await expect.element(headText("2つ目の題")).toBeVisible();
    await expect.element(page.getByText("N3", { exact: true })).toBeVisible();
    await expect.element(comparedWith("N1")).toBeVisible();
    await expect.element(page.getByText("C の2つ目の文です。")).toBeVisible();
    await expect.element(changedMark(cardB())).toBeInTheDocument();
    await expect
      .element(page.getByText("X の2つ目の文です。"))
      .toBeInTheDocument();
    await expect
      .element(page.getByText("D を足した文です。"))
      .not.toBeInTheDocument();
  });

  it("今のバージョンの行を押すと、開いたときのバージョンと比べる相手に戻る", async () => {
    await openScreen(NOW);
    await view(2);
    await expect.element(headText("2つ目の題")).toBeVisible();
    await view(3);
    await expect.element(headText("今の題")).toBeVisible();
    await expect.element(comparedWith("N3")).toBeVisible();
    await expect.element(page.getByText("C の3つ目の文です。")).toBeVisible();
    await expect.element(olderMark(cardB())).toBeInTheDocument();
  });

  it("最初のバージョンでは、比べる相手を出さず、変わった印も付けない", async () => {
    await openScreen(NOW);
    await view(1);
    await expect.element(headText("1つ目の題")).toBeVisible();
    await expect.element(comparing()).not.toBeInTheDocument();
    await expect.element(changedMark(cardC())).not.toBeInTheDocument();
    await expect.element(changedMark(cardB())).not.toBeInTheDocument();
  });

  it("前のバージョンを見ているあいだは、時計のボタンが押した状態になり、選択肢を押せない", async () => {
    await openScreen(NOW);
    await expect
      .element(clockOf(cardC()))
      .toHaveAttribute("aria-pressed", "false");
    await view(2);
    await expect
      .element(clockOf(cardC()))
      .toHaveAttribute("aria-pressed", "true");
    await expect
      .element(page.getByRole("button", { name: "A3 を進める" }))
      .toBeDisabled();
  });

  it("バージョンを替えても、同じカードに留まる", async () => {
    await openScreen(NOW);
    await moveTo(cardB(), "{ArrowLeft}");
    await view(1, cardB());
    await expect
      .element(page.getByText("B の1つ目の文です。"))
      .toBeInViewport({ ratio: 0.5 });
    await expect
      .element(page.getByText("C の1つ目の文です。"))
      .not.toBeInViewport({ ratio: 0.5 });
  });

  it("別の行へ移って戻っても、選んだバージョンのまま出す", async () => {
    await openScreen(NOW);
    await view(1);
    await expect.element(headText("1つ目の題")).toBeVisible();
    await userEvent.keyboard("{PageUp}");
    await expect.element(headText("Action 2")).toBeVisible();
    await userEvent.keyboard("{PageDown}");
    await expect.element(headText("1つ目の題")).toBeVisible();
  });

  // 移った先にも同じ番号の行があるのは、選んだバージョンを行の番号だけで持つと、その行にも当たるため。
  // 先に1回行き来するのは、初めて訪れる先は読み込み中の画面を挟み、そこで選んだバージョンが捨てられるため。
  it.each([
    {
      name: "セッション",
      to: "o/r · abcd",
      title: "よその題",
      back: "o/r · s1",
    },
    {
      name: "見る範囲",
      to: "決着したものも含めて全部",
      title: "今の題",
      back: "未処理と画面で返事したもの",
    },
  ])(
    "$name を移ると、選んだバージョンを捨て、移った先でも戻っても今のバージョンを出す",
    async ({ to, title, back }) => {
      const { fields, earlier } = mainChain();
      const only = (t: string) => [action(4, { ...fields, title: t })];
      fakeState.server = newServer({
        actions: only("今の題"),
        elsewhere: {
          cse_0002abcd: { actions: only("よその題"), requests: [] },
        },
        sessions: [sessionRow("s1"), sessionRow("cse_0002abcd")],
      });
      seedEarlier(fakeState.server, "action", 4, earlier);
      const moveBy = async (name: string) => {
        await userEvent.click(moreButton());
        await userEvent.click(page.getByRole("link", { name }));
      };
      await openScreen("/sessions/s1");
      await moveBy(to);
      await expect.element(headText(title)).toBeVisible();
      await moveBy(back);
      await expect.element(headText("今の題")).toBeVisible();
      await view(1);
      await expect.element(headText("1つ目の題")).toBeVisible();
      await moveBy(to);
      await expect.element(headText(title)).toBeVisible();
      await moveBy(back);
      await expect.element(headText("今の題")).toBeVisible();
      await expect.element(comparedWith("N3")).toBeVisible();
    },
  );
});

describe("比べる相手を読めていないとき", () => {
  const failed = () =>
    page.getByRole("img", { name: "前のバージョンを読み込めませんでした" });
  const before = () =>
    page.getByRole("button", { name: "前の文", exact: true }).first();

  it("読めなかったことを示し、画面に戻って読めたら、消して変化を出す", async () => {
    fakeState.server.failing.add("loadEarlierVersions");
    await openScreen(NOW);
    await expect.element(failed(), { timeout: 5000 }).toBeVisible();
    await expect.element(comparedWith("N3")).toBeVisible();
    await expect.element(before()).not.toBeInTheDocument();
    fakeState.server.failing.clear();
    returnToPage();
    await expect.element(before()).toBeVisible();
    await expect.element(failed()).not.toBeInTheDocument();
  });

  it("読んでいるあいだは、読み込み中だと示す", async () => {
    const release = holdWrites(fakeState.server, ["loadEarlierVersions"]);
    await openScreen(NOW);
    const loading = page.getByRole("img", { name: "読み込み中" });
    await expect.element(loading).toBeVisible();
    release();
    await expect.element(before()).toBeVisible();
    await expect.element(loading).not.toBeInTheDocument();
  });

  it("比べる相手が無ければ、読めなくても何も出さない", async () => {
    const { fields, earlier } = mainChain();
    serveMain({ fields: { ...fields, compared_with: null }, earlier });
    fakeState.server.failing.add("loadEarlierVersions");
    await openScreen(NOW);
    await openSheet();
    await expect
      .element(versionDialog().getByText("読み込めませんでした"), {
        timeout: 5000,
      })
      .toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(versionDialog()).not.toBeInTheDocument();
    await expect.element(failed()).not.toBeInTheDocument();
  });
});

describe("比べる相手を選び直す", () => {
  it("比べるボタンを押すと、シートが閉じ、番号と変わった印が、その相手と比べたものになる", async () => {
    await openScreen(NOW);
    await expect.element(comparedWith("N3")).toBeVisible();
    await expect.element(olderMark(cardB())).toBeInTheDocument();
    await compare(1);
    await expect.element(versionDialog()).not.toBeInTheDocument();
    await expect.element(comparedWith("N1")).toBeVisible();
    await expect.element(changedMark(cardB())).toBeInTheDocument();
    await expect.element(olderMark(cardB())).not.toBeInTheDocument();
    await moveTo(cardB(), "{ArrowLeft}");
    await userEvent.click(
      cardB().getByRole("button", { name: "前の文", exact: true }).first(),
    );
    await expect.element(cardB().getByText("B 見出し1")).toBeVisible();
  });

  it("相手を1つ前に選び直すと、その相手より前に変わったカードに、前に変わった印が戻る", async () => {
    await openScreen(NOW);
    await compare(1);
    await expect.element(olderMark(cardB())).not.toBeInTheDocument();
    await compare(2);
    await expect.element(comparedWith("N3")).toBeVisible();
    await expect.element(olderMark(cardB())).toBeInTheDocument();
    await expect.element(changedMark(cardB())).not.toBeInTheDocument();
    await expect.element(changedMark(cardC())).toBeInTheDocument();
  });

  it("比べている相手のボタンをもう一度押すと、比べる相手が無くなる", async () => {
    await openScreen(NOW);
    await compare(2);
    await expect.element(comparing()).not.toBeInTheDocument();
    await expect.element(changedMark(cardC())).not.toBeInTheDocument();
    await expect.element(headText("今の題")).toBeVisible();
  });

  it("問いと題が相手と違えば、上の行を押すと前の文が開き、同じなら押せない", async () => {
    await openScreen(NOW);
    const question = headText("今の問い？");
    const before = page.getByRole("button", { name: "前の文", exact: true });
    await userEvent.click(headText("今の題"));
    await expect.element(headText("2つ目の題")).toBeVisible();
    await userEvent.click(question);
    await expect.element(headText("1つ目の問い？")).not.toBeInTheDocument();
    await compare(1);
    await expect.element(before.first()).toBeVisible();
    await userEvent.click(question);
    await expect.element(headText("1つ目の問い？")).toBeVisible();
  });

  it("今のバージョンで問いが無くなっていても、上の行を押すと前の問いが開く", async () => {
    const { fields, earlier } = chainOf("request", {
      seqs: [1, 2],
      versions: [
        [{ key: "how", body: A_TEXT }],
        [{ key: "how", body: A_TEXT }],
      ],
      earlierFields: [{ title: "Request 2", question: "無くなった問い？" }],
      comparedWith: 1,
    });
    fakeState.server = newServer({ requests: [request(2, fields)] });
    seedEarlier(fakeState.server, "request", 2, earlier);
    await openScreen("/sessions/s1?tab=requests&at=N2");
    const before = page.getByRole("button", { name: "前の文", exact: true });
    await expect.element(before).toBeVisible();
    await userEvent.click(before);
    await expect.element(headText("無くなった問い？")).toBeVisible();
  });

  it("変わっていないカードには、どの相手でも印を付けない", async () => {
    await openScreen(NOW);
    await compare(1);
    await expect.element(comparedWith("N1")).toBeVisible();
    await expect
      .element(cardOf(A_TEXT).getByRole("img"))
      .not.toBeInTheDocument();
  });
});
