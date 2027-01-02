import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import type { ScreenExample } from "../../shared/model/responses";
import { queryClient } from "../../apps/ui/client/src/queries";
import {
  count,
  example,
  examplesServer,
  fullExamples,
  OTHER,
  star,
  writesDone,
} from "./examples-helpers";
import {
  fakeState,
  holdWrites,
  newServer,
  savedExamples,
  seedEarlier,
} from "./gateway-fake";
import { action, chainOf, sessionRow } from "./gateway-seed";
import { NARROW, resize } from "./pc-helpers";
import { moreButton, openScreen, rail, shown } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const scopeSheet = () => page.getByRole("dialog", { name: "見る範囲" });
const list = () => page.getByRole("dialog", { name: "良い例", exact: true });
const rows = () => list().getByRole("listitem");
const onRow = async (id: string, title: string) => {
  await expect
    .element(rail())
    .toHaveAttribute("aria-valuetext", `${id} ${title}`);
};

async function openList() {
  await userEvent.click(moreButton());
  await userEvent.click(
    scopeSheet().getByRole("button", { name: "良い例の一覧" }),
  );
  await expect.element(list()).toBeVisible();
}

beforeEach(async () => {
  await resize(NARROW);
  fakeState.server = examplesServer();
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("問いの上の行の星", () => {
  it("押すと、出している行の1件が良い例になり、もう一度押すと外れる", async () => {
    await openScreen("/sessions/s1?at=N1");
    await userEvent.click(star("良い例にする"));
    await expect
      .element(star("良い例から外す"))
      .toHaveAttribute("aria-pressed", "true");
    expect(savedExamples(fakeState.server)).toEqual(["s1 action 1"]);
    await userEvent.click(star("良い例から外す"));
    await expect.element(star("良い例にする")).toBeVisible();
    expect(savedExamples(fakeState.server)).toEqual([]);
  });

  it("良い例になっているかを、出している行ごとに示す", async () => {
    fakeState.server.examples = [example(1, "action", 2)];
    await openScreen("/sessions/s1?at=N1");
    await expect.element(star("良い例にする")).toBeVisible();
    await userEvent.keyboard("{PageDown}");
    await onRow("N2", "Action 2");
    await expect.element(star("良い例から外す")).toBeVisible();
  });

  it("届かずに失敗すると、星に失敗の印を付け、押し直すと付けられる", async () => {
    fakeState.server.networkDown.add("postExample");
    await openScreen("/sessions/s1?at=N1");
    await userEvent.click(star("良い例にする"));
    const failed = page.getByRole("button", {
      name: "良い例にする。失敗しました",
    });
    await expect.element(failed).toBeVisible();
    fakeState.server.networkDown.delete("postExample");
    await userEvent.click(failed);
    await expect.element(star("良い例から外す")).toBeVisible();
    expect(savedExamples(fakeState.server)).toEqual(["s1 action 1"]);
  });
});

describe("良い例が上限まであるときの星", () => {
  beforeEach(() => {
    fakeState.server.examples = fullExamples();
  });

  it("押すと、文を出さずに一覧を開き、1件外してから押し直すと付く", async () => {
    await openScreen("/sessions/s1?at=N1");
    await userEvent.click(star("良い例にする"));
    await expect.element(list()).toBeVisible();
    await expect.element(count("30/30")).toBeVisible();
    await expect
      .element(page.getByText("できませんでした", { exact: false }))
      .not.toBeInTheDocument();
    await userEvent.click(rows().nth(0).getByRole("button", { name: "外す" }));
    await expect.element(count("29/30")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(list()).not.toBeInTheDocument();
    await userEvent.click(star("良い例にする"));
    await expect.element(star("良い例から外す")).toBeVisible();
    expect(savedExamples(fakeState.server)).toContain("s1 action 1");
  });

  it("ほかの画面が付けて上限になっていたときも、件数を 30/30 と出す", async () => {
    const [first, ...others] = fullExamples();
    fakeState.server.examples = others;
    await openScreen("/sessions/s1?at=N1");
    await expect.element(star("良い例にする")).toBeVisible();
    fakeState.server.examples = [...others, first as ScreenExample];
    await userEvent.click(star("良い例にする"));
    await expect.element(count("30/30")).toBeVisible();
    await expect.element(rows()).toHaveLength(30);
  });

  it("断られた後の読み直しが届かないと、一覧を開かず、星に失敗の印を付ける", async () => {
    const [first, ...others] = fullExamples();
    fakeState.server.examples = others;
    await openScreen("/sessions/s1?at=N1");
    await expect.element(star("良い例にする")).toBeVisible();
    fakeState.server.examples = [...others, first as ScreenExample];
    fakeState.server.networkDown.add("loadScreen");
    await userEvent.click(star("良い例にする"));
    await expect
      .element(
        page.getByRole("button", { name: "良い例にする。失敗しました" }),
        { timeout: 5000 },
      )
      .toBeVisible();
    await expect.element(list()).not.toBeInTheDocument();
  });

  it("断られる前にほかの行へ移っていたら、一覧を開かない", async () => {
    const release = holdWrites(fakeState.server, ["postExample"]);
    await openScreen("/sessions/s1?at=N1");
    await userEvent.click(star("良い例にする"));
    await userEvent.keyboard("{PageDown}");
    await onRow("N2", "Action 2");
    release();
    await writesDone();
    await expect.element(list()).not.toBeInTheDocument();
  });

  it("断られる前にコメントを書き始めていたら、一覧を開かずに書きかけを残し、星に失敗の印を付ける", async () => {
    const release = holdWrites(fakeState.server, ["postExample"]);
    await openScreen("/sessions/s1?at=N1");
    await userEvent.click(star("良い例にする"));
    await userEvent.click(
      page
        .getByRole("tablist", { name: "表示するもの" })
        .getByRole("button", { name: "コメント", exact: true }),
    );
    const box = page.getByRole("dialog").getByRole("textbox");
    await userEvent.fill(box, "書きかけ");
    release();
    await writesDone();
    await expect.element(list()).not.toBeInTheDocument();
    await expect.element(box).toHaveValue("書きかけ");
    await userEvent.keyboard("{Escape}");
    await expect
      .element(page.getByRole("button", { name: "良い例にする。失敗しました" }))
      .toBeVisible();
  });
});

describe("良い例の一覧", () => {
  it("⋯ のシートの星で開き、印を付けた順に、番号・題・workspace を並べる", async () => {
    fakeState.server.examples = [
      example(5, "work", 3),
      example(6, "action", 20, OTHER),
    ];
    await openScreen("/sessions/s1?at=N1");
    await openList();
    await expect.element(scopeSheet()).not.toBeInTheDocument();
    await expect.element(rows()).toHaveLength(2);
    await expect.element(rows().nth(0)).toHaveTextContent("N3Request 3o/r");
    await expect.element(rows().nth(1)).toHaveTextContent("N20Action 20x/y");
  });

  it("外すと戻すボタンに替わり、戻すと同じ1件がまた良い例になる", async () => {
    fakeState.server.examples = [example(5, "action", 1)];
    await openScreen("/sessions/s1?at=N2");
    await openList();
    await userEvent.click(list().getByRole("button", { name: "外す" }));
    await expect
      .element(list().getByRole("button", { name: "戻す" }))
      .toBeVisible();
    expect(savedExamples(fakeState.server)).toEqual([]);
    await userEvent.click(list().getByRole("button", { name: "戻す" }));
    await expect
      .element(list().getByRole("button", { name: "外す" }))
      .toBeVisible();
    expect(savedExamples(fakeState.server)).toEqual(["s1 action 1"]);
    await userEvent.click(list().getByRole("button", { name: "外す" }));
    expect(savedExamples(fakeState.server)).toEqual([]);
  });

  it("上限まであるときも、1件外して戻せる", async () => {
    fakeState.server.examples = fullExamples();
    await openScreen("/sessions/s1?at=N1");
    await openList();
    const first = rows().nth(0);
    await userEvent.click(first.getByRole("button", { name: "外す" }));
    await expect.element(count("29/30")).toBeVisible();
    await userEvent.click(first.getByRole("button", { name: "戻す" }));
    await expect.element(count("30/30")).toBeVisible();
    await expect
      .element(first.getByRole("button", { name: "外す" }))
      .toBeVisible();
    expect(savedExamples(fakeState.server)).toHaveLength(30);
  });

  it("下へ送っても、件数が見えたままになる", async () => {
    fakeState.server.examples = fullExamples();
    await openScreen("/sessions/s1?at=N1");
    await openList();
    rows().nth(29).element().scrollIntoView();
    await expect.element(rows().nth(0)).not.toBeInViewport();
    await expect.element(count("30/30")).toBeInViewport();
  });

  it("同じセッションの行を押すと、シートを閉じてその1件へ移る", async () => {
    fakeState.server.examples = [example(5, "work", 3)];
    const router = await openScreen("/sessions/s1?at=N1");
    await openList();
    await userEvent.click(rows().getByRole("button", { name: /Request 3/u }));
    await expect.element(list()).not.toBeInTheDocument();
    await expect.element(shown("request", 3)).toBeVisible();
    await vi.waitFor(() => {
      expect(router.state.location.search).toBe("?at=N3&tab=requests");
    });
  });

  it("ほかのセッションの行を押すと、そのセッションの、決着したものも含めた並びのその1件へ移る", async () => {
    fakeState.server.examples = [example(5, "action", 21, OTHER)];
    const router = await openScreen("/sessions/s1?at=N1");
    await openList();
    await userEvent.click(rows().getByRole("button", { name: /Action 21/u }));
    await onRow("N21", "Action 21");
    expect(router.state.location.pathname).toBe(`/sessions/${OTHER}`);
    expect(new URLSearchParams(router.state.location.search).get("scope")).toBe(
      "all",
    );
  });
});

describe("出し直されていない件の良い例", () => {
  it.each([
    { from: "同じセッション", seq: 2, session: "s1" },
    { from: "ほかのセッション", seq: 21, session: OTHER },
  ])(
    "$from の行を押すと、時計のボタンの無い今のバージョンで開き、選択肢を押せる",
    async ({ seq, session }) => {
      fakeState.server.examples = [example(5, "action", seq, session)];
      await openScreen("/sessions/s1?at=N1");
      await openList();
      await userEvent.click(rows().getByRole("button", { name: /Action/u }));
      await onRow(`N${String(seq)}`, `Action ${String(seq)}`);
      await expect
        .element(page.getByRole("button", { name: `A${String(seq)} を進める` }))
        .toBeEnabled();
      await expect
        .element(page.getByRole("button", { name: "バージョン", exact: true }))
        .not.toBeInTheDocument();
    },
  );
});

const reissued = () => {
  const { fields, earlier } = chainOf("action", {
    seqs: [1, 3],
    versions: [
      [{ key: "a", body: "出し直し前の本文です" }],
      [{ key: "a", body: "出し直し後の本文です" }],
    ],
    seenThrough: 1,
    comparedWith: 1,
    changedSinceSeen: ["a"],
    changed: ["a"],
  });
  return { item: action(3, { ...fields, title: "Action 3" }), earlier };
};
describe("印を付けたバージョンが出し直されたあとの良い例の一覧", () => {
  it("同じセッションの行を押すと、その項目の今のバージョンの行へ移り、印を付けたバージョンを開く", async () => {
    const { item, earlier } = reissued();
    fakeState.server = newServer({
      actions: [item, action(2)],
      requests: [],
      sessions: [sessionRow("s1")],
    });
    seedEarlier(fakeState.server, "action", 3, earlier);
    fakeState.server.examples = [example(5, "action", 1)];
    await openScreen("/sessions/s1?at=N2");
    await openList();
    await userEvent.click(rows().getByRole("button", { name: /Action 1/u }));
    await onRow("N3", "Action 3");
    await expect.element(page.getByText("Action 1")).toBeVisible();
    await expect.element(page.getByText("出し直し前の本文です")).toBeVisible();
  });

  it("ほかのセッションの行を押しても、その項目の今のバージョンの行へ移り、印を付けたバージョンを開く", async () => {
    const { item, earlier } = reissued();
    fakeState.server = newServer({
      actions: [action(1)],
      requests: [],
      elsewhere: { [OTHER]: { actions: [action(20), item], requests: [] } },
      sessions: [sessionRow("s1"), sessionRow(OTHER)],
    });
    seedEarlier(fakeState.server, "action", 3, earlier);
    fakeState.server.examples = [example(6, "action", 1, OTHER)];
    await openScreen("/sessions/s1?at=N1");
    await openList();
    await userEvent.click(rows().getByRole("button", { name: /Action 1/u }));
    await onRow("N3", "Action 3");
    await expect.element(page.getByText("出し直し前の本文です")).toBeVisible();
  });
});

describe("印を付けたバージョンが出し直されたあとの星", () => {
  const openReissued = async (marks: ScreenExample[]) => {
    const { item, earlier } = reissued();
    fakeState.server = newServer({
      actions: [item, action(2)],
      requests: [],
      sessions: [sessionRow("s1")],
    });
    seedEarlier(fakeState.server, "action", 3, earlier);
    fakeState.server.examples = marks;
    await openScreen("/sessions/s1?at=N3");
    await onRow("N3", "Action 3");
  };

  it("前のバージョンに印があれば、今のバージョンの星も塗って出す", async () => {
    await openReissued([example(5, "action", 1)]);
    await expect
      .element(star("良い例から外す"))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("押すと印を外して星が空になり、もう一度押すと今のバージョンに付く", async () => {
    await openReissued([example(5, "action", 1)]);
    await userEvent.click(star("良い例から外す"));
    await expect.element(star("良い例にする")).toBeVisible();
    expect(savedExamples(fakeState.server)).toEqual([]);
    await userEvent.click(star("良い例にする"));
    await expect.element(star("良い例から外す")).toBeVisible();
    expect(savedExamples(fakeState.server)).toEqual(["s1 action 3"]);
  });

  it("2つのバージョンに印があるときは、1回押せば両方外れて星が空になる", async () => {
    await openReissued([example(5, "action", 1), example(6, "action", 3)]);
    await userEvent.click(star("良い例から外す"));
    await expect.element(star("良い例にする")).toBeVisible();
    expect(savedExamples(fakeState.server)).toEqual([]);
  });
});
