import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import type { ScreenExample } from "../../shared/model/responses";
import { queryClient } from "../../apps/ui/client/src/queries";
import {
  fakeState,
  newServer,
  savedExamples,
  seedEarlier,
} from "./gateway-fake";
import { action, chainOf, request, sessionRow } from "./gateway-seed";
import { NARROW, GRID_WINDOW, resize, sidebar } from "./pc-helpers";
import { moreButton, openScreen, rail, shown } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const OTHER = "cse_0002abcd";

const example = (
  id: number,
  kind: ScreenExample["kind"],
  seq: number,
  session = "s1",
): ScreenExample => ({
  id,
  kind,
  session_id: session,
  workspace: session === "s1" ? "o/r" : "x/y",
  seq,
  title: `${kind === "action" ? "Action" : "Request"} ${seq}`,
});

const star = (name: "良い例にする" | "良い例から外す") =>
  page.getByRole("button", { name, exact: true });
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
  fakeState.server = newServer({
    actions: [action(1), action(2)],
    requests: [request(3)],
    elsewhere: { [OTHER]: { actions: [action(20), action(21)], requests: [] } },
    sessions: [sessionRow("s1"), sessionRow(OTHER)],
  });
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

  it("上限で断られると、外してから付けるよう文で知らせ、星は押されていないままにする", async () => {
    fakeState.server.failingWith.set("postExample", {
      status: 409,
      code: "too_many_examples",
    });
    await openScreen("/sessions/s1?at=N1");
    await userEvent.click(star("良い例にする"));
    await expect
      .element(page.getByText("良い例は 30 件までです", { exact: false }))
      .toBeVisible();
    await expect
      .element(star("良い例にする"))
      .toHaveAttribute("aria-pressed", "false");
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

describe("840px 以上の良い例の一覧", () => {
  it("サイドバーの下の端の星で、右の枠に開き、コメントの欄を開くと閉じる", async () => {
    await resize(GRID_WINDOW);
    fakeState.server.examples = [example(5, "action", 2)];
    await openScreen(
      "/sessions/s1?at=N1",
      [],
      page.getByRole("button", { name: "サイドバー" }),
    );
    await userEvent.click(
      sidebar().getByRole("button", { name: "良い例の一覧" }),
    );
    const pane = page.getByRole("complementary", { name: "良い例" });
    await expect.element(pane.getByRole("listitem")).toHaveLength(1);
    await userEvent.click(
      page
        .getByRole("toolbar", { name: "操作" })
        .getByRole("button", { name: "コメント" }),
    );
    await expect.element(pane).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("complementary", { name: "コメント" }))
      .toBeVisible();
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
