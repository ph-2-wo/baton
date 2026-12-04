// done-card.test.tsx を max-lines の 500 行に収めるため、putDone のレスポンスの後に refetch が保存前の中身を返すテストはここに置く。
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { cardOf, goToCard, openCards } from "./card-helpers";
import {
  fakeState,
  holdLoadReply,
  holdWrites,
  newServer,
  savedDone,
} from "./gateway-fake";
import { bodyOf, request } from "./gateway-seed";
import { deckIsReady, IN_VIEW } from "./lane-helpers";
import { returnToPage } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const doneButton = () =>
  page.getByRole("button", { name: "やった", exact: true });
const saved = () => savedDone(fakeState.server, 1);

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("選択肢の無い依頼の「やった」を送っているあいだ", () => {
  it("読み直しが保存の前の中身を読み、応答の後にそれが着いても、押した状態が消えない", async () => {
    fakeState.server = newServer({ requests: [request(1)] });
    await openCards(cardOf(bodyOf("request", 1)), { tab: "requests" });
    await deckIsReady(0, 2);
    await goToCard(0, 1, 2);
    await expect.element(doneButton()).toBeInViewport(IN_VIEW);
    const releaseWrite = holdWrites(fakeState.server, ["putDone"]);
    const releaseReply = holdLoadReply(fakeState.server, "s1");
    await userEvent.click(doneButton());
    returnToPage();
    releaseWrite();
    await vi.waitFor(() => {
      expect(saved().kind).toBe("completed");
    });
    releaseReply();
    // releaseReply の後の loadScreen の値が render されるのを待つため、続けて doneButton を押す。
    await userEvent.click(doneButton());
    await vi.waitFor(() => {
      expect(saved().kind).toBeNull();
    });
  });
});
