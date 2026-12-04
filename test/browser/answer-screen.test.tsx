import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { goToCard } from "./card-helpers";
import { fakeState, holdWrites, newServer } from "./gateway-fake";
import { action, request } from "./gateway-seed";
import { deckIsReady } from "./lane-helpers";
import { openScreen } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const count = (tab: "決めること" | "お願い", n: number) =>
  page.getByRole("tab", { name: tab }).getByText(String(n), { exact: true });

async function toAnswer() {
  await deckIsReady(0, 2);
  await goToCard(0, 1, 2);
}

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("答えを押した時点で、タブの件数が減る", () => {
  it("アクションの選択肢を押すと、決めることの件数が減り、解除すると戻る", async () => {
    fakeState.server = newServer({ actions: [action(1), action(2)] });
    await openScreen("/sessions/s1");
    await expect.element(count("決めること", 2)).toBeVisible();
    await toAnswer();
    await userEvent.click(page.getByRole("button", { name: "A1 を進める" }));
    await expect.element(count("決めること", 1)).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "A1 を進める" }));
    await expect.element(count("決めること", 2)).toBeVisible();
  });

  it("保存の応答を待つあいだも、件数は減っている", async () => {
    fakeState.server = newServer({ actions: [action(1), action(2)] });
    await openScreen("/sessions/s1");
    await toAnswer();
    const release = holdWrites(fakeState.server, ["putChoice"]);
    await userEvent.click(page.getByRole("button", { name: "A1 を進める" }));
    await expect.element(count("決めること", 1)).toBeVisible();
    release();
    await expect.element(count("決めること", 1)).toBeVisible();
  });

  it("取り下げの選択肢を押しても、件数が減る", async () => {
    fakeState.server = newServer({
      actions: [
        action(1, {
          choices: [
            {
              key: "no",
              label: "見送る",
              kind: "withdrawn",
              reason: "rejected",
              recommended: false,
            },
          ],
        }),
        action(2),
      ],
    });
    await openScreen("/sessions/s1");
    await toAnswer();
    await userEvent.click(page.getByRole("button", { name: "見送る" }));
    await expect.element(count("決めること", 1)).toBeVisible();
  });

  it("送れなかったら、件数は元に戻る", async () => {
    fakeState.server = newServer({ actions: [action(1), action(2)] });
    await openScreen("/sessions/s1");
    await toAnswer();
    fakeState.server.failing.add("putChoice");
    await userEvent.click(page.getByRole("button", { name: "A1 を進める" }));
    await expect
      .element(page.getByRole("img", { name: "送れませんでした" }))
      .toBeVisible();
    await expect.element(count("決めること", 2)).toBeVisible();
  });

  it("依頼の「やった」を押すと、お願いの件数が減り、解除すると戻る", async () => {
    fakeState.server = newServer({ requests: [request(1), request(2)] });
    await openScreen("/sessions/s1?tab=requests");
    await expect.element(count("お願い", 2)).toBeVisible();
    await toAnswer();
    await userEvent.click(
      page.getByRole("button", { name: "やった", exact: true }).first(),
    );
    await expect.element(count("お願い", 1)).toBeVisible();
    await userEvent.click(
      page.getByRole("button", { name: "やった", exact: true }).first(),
    );
    await expect.element(count("お願い", 2)).toBeVisible();
  });

  it("保存の応答を待つあいだも、お願いの件数は減っている", async () => {
    fakeState.server = newServer({ requests: [request(1), request(2)] });
    await openScreen("/sessions/s1?tab=requests");
    await toAnswer();
    const release = holdWrites(fakeState.server, ["putDone"]);
    await userEvent.click(
      page.getByRole("button", { name: "やった", exact: true }).first(),
    );
    await expect.element(count("お願い", 1)).toBeVisible();
    release();
    await expect.element(count("お願い", 1)).toBeVisible();
  });
});
