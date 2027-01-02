import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent, type Locator } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import {
  fakeState,
  holdWrites,
  newServer,
  savedChoice,
  savedDone,
  seedEarlier,
} from "./gateway-fake";
import { action, chainOf, request } from "./gateway-seed";
import { NARROW, resize } from "./pc-helpers";
import { moreButton, openScreen } from "./screen-helpers";
import { clockOf, headText } from "./version-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

// 前のバージョンと今のバージョンで選択肢の key が同じなのは、key だけで印を出すと前のバージョンにも出るため。
const choices = (version: string) => [
  {
    key: "go",
    label: `${version}を進める`,
    kind: "approved" as const,
    reason: null,
    recommended: false,
  },
  {
    key: "stop",
    label: `${version}をやめる`,
    kind: "withdrawn" as const,
    reason: "rejected" as const,
    recommended: false,
  },
];
const how = (body: string) => [{ key: "how", body }];

// 決めることの N1 と N2、お願いの N5 と N6 が、それぞれ1つの項目の2つのバージョン。
const serve = () => {
  const decision = chainOf("action", {
    seqs: [1, 2],
    versions: [how("前の本文です。"), how("今の本文です。")],
    earlierFields: [{ title: "前の題" }],
    comparedWith: 1,
  });
  const work = chainOf("request", {
    seqs: [5, 6],
    versions: [how("前の手順です。"), how("今の手順です。")],
    earlierFields: [{ title: "前の題" }],
    comparedWith: 5,
  });
  fakeState.server = newServer({
    actions: [
      action(2, {
        ...decision.fields,
        title: "今の題",
        choices: choices("今"),
      }),
    ],
    requests: [request(6, { ...work.fields, title: "今の題" })],
  });
  seedEarlier(
    fakeState.server,
    "action",
    2,
    decision.earlier.map((v) =>
      v.item_kind === "action" ? { ...v, choices: choices("前") } : v,
    ),
  );
  seedEarlier(fakeState.server, "request", 6, work.earlier);
};

beforeEach(async () => {
  await resize(NARROW);
  serve();
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

// 失敗の印は、読み上げの名前の終わりに付くので、名前の頭で探す。
const button = (name: string) =>
  page.getByRole("button", { name: new RegExp(`^${name}`, "u") });
const failMark = () => page.getByRole("img", { name: "送れませんでした" });
const pickVersion = async (n: number) => {
  await userEvent.click(clockOf(page.getByRole("article").last()));
  await userEvent.click(
    page.getByRole("button", {
      name: new RegExp(
        String.raw`^バージョン${String(n)}（N\d）(?!と比べる)`,
        "u",
      ),
    }),
  );
  await expect.element(headText(n === 1 ? "前の題" : "今の題")).toBeVisible();
};

interface Case {
  name: string;
  url: string;
  write: "putChoice" | "putDone";
  press: () => Locator;
  past: () => Locator;
}

const CASES: Case[] = [
  {
    name: "選択肢",
    url: "/sessions/s1?at=N2",
    write: "putChoice",
    press: () => button("今を進める"),
    past: () => button("前を進める"),
  },
  {
    name: "やった",
    url: "/sessions/s1?tab=requests&at=N6",
    write: "putDone",
    press: () => button("やった"),
    past: () => button("やった"),
  },
];

describe("返事を送っている途中で、別のバージョンを見る", () => {
  it.each(CASES)(
    "$name が送れないと、前のバージョンには失敗の印を出さず、今のバージョンへ戻ると出す",
    async ({ url, write, press, past }) => {
      await openScreen(url);
      const release = holdWrites(fakeState.server, [write]);
      fakeState.server.failing.add(write);
      await userEvent.click(press());
      await expect.element(press()).toHaveAttribute("aria-pressed", "true");
      await pickVersion(1);
      await expect.element(past()).toHaveAttribute("aria-pressed", "false");
      release();
      await vi.waitFor(() => {
        expect(queryClient.isMutating()).toBe(0);
      });
      await expect.element(past()).toBeVisible();
      await expect.element(failMark()).not.toBeInTheDocument();
      await pickVersion(2);
      await expect.element(failMark()).toBeVisible();
      await expect.element(press()).toHaveAttribute("aria-pressed", "false");
    },
  );

  it("今のバージョンへ戻って別の選択肢を押しても送られず、最初に押したものが保存される", async () => {
    await openScreen("/sessions/s1?at=N2");
    const release = holdWrites(fakeState.server, ["putChoice"]);
    await userEvent.click(button("今を進める"));
    await pickVersion(1);
    await pickVersion(2);
    await expect
      .element(button("今を進める"))
      .toHaveAttribute("aria-pressed", "true");
    await userEvent.click(button("今をやめる"));
    release();
    await vi.waitFor(() => {
      expect(queryClient.isMutating()).toBe(0);
    });
    expect(savedChoice(fakeState.server, 2)).toBe("go");
    await expect
      .element(button("今を進める"))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("今のバージョンへ戻って「やった」をもう一度押しても送られず、やったまま保存される", async () => {
    await openScreen("/sessions/s1?tab=requests&at=N6");
    const release = holdWrites(fakeState.server, ["putDone"]);
    await userEvent.click(button("やった"));
    await pickVersion(1);
    await pickVersion(2);
    await userEvent.click(button("やった"));
    release();
    await vi.waitFor(() => {
      expect(queryClient.isMutating()).toBe(0);
    });
    expect(savedDone(fakeState.server, 6).kind).toBe("completed");
    await expect
      .element(button("やった"))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("まだ読めていない前のバージョンを良い例の一覧から開いても、今のバージョンへ戻ると失敗の印を出す", async () => {
    fakeState.server.examples = [
      {
        id: 1,
        kind: "action",
        session_id: "s1",
        workspace: "o/r",
        seq: 1,
        title: "前の題",
      },
    ];
    holdWrites(fakeState.server, ["loadEarlierVersions"]);
    const release = holdWrites(fakeState.server, ["putChoice"]);
    fakeState.server.failing.add("putChoice");
    await openScreen("/sessions/s1?at=N2");
    await userEvent.click(button("今を進める"));
    await userEvent.click(moreButton());
    await userEvent.click(button("良い例の一覧"));
    await userEvent.click(
      page
        .getByRole("listitem")
        .getByRole("button")
        .filter({ hasText: "前の題" }),
    );
    await expect.element(button("今を進める")).not.toBeInTheDocument();
    release();
    await vi.waitFor(() => {
      expect(queryClient.isMutating()).toBe(0);
    });
    await pickVersion(2);
    await expect.element(failMark()).toBeVisible();
  });
});
