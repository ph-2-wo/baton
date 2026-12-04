import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import type {
  RequestChoice,
  RequestDecisionRow,
} from "../../shared/model/actions";
import { queryClient } from "../../apps/ui/client/src/queries";
import { cardOf, goToCard, openCards } from "./card-helpers";
import {
  fakeState,
  holdLoad,
  holdWrites,
  newServer,
  savedDone,
} from "./gateway-fake";
import { bodyOf, request } from "./gateway-seed";
import { deckIsReady, IN_VIEW, oddOne } from "./lane-helpers";
import { openScreen, returnToPage } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const CHOICES: RequestChoice[] = [
  {
    key: "done",
    label: "済ませた",
    kind: "completed",
    reason: null,
    recommended: false,
  },
  {
    key: "fix",
    label: "直してほしい",
    kind: "withdrawn",
    reason: "sent_back",
    recommended: false,
  },
  {
    key: "unclear",
    label: "分かりにくい",
    kind: "withdrawn",
    reason: "sent_back",
    recommended: false,
  },
];
const LABELS = ["済ませた", "直してほしい", "分かりにくい"] as const;

// おすすめの選択肢は、読み上げの名前の終わりに「おすすめ」が付くので、名前の頭で探す。
const choiceButton = (label: string) =>
  page.getByRole("button", { name: new RegExp(`^${label}`, "u") });
const doneButton = () =>
  page.getByRole("button", { name: "やった", exact: true });
const seeded = (fields: Parameters<typeof request>[1] = {}) => {
  fakeState.server = newServer({ requests: [request(1, fields)] });
};
const saved = () => savedDone(fakeState.server, 1);

async function openAnswer(ready = choiceButton(LABELS[0])) {
  await openCards(cardOf(bodyOf("request", 1)), { tab: "requests" });
  await deckIsReady(0, 2);
  await goToCard(0, 1, 2);
  await expect.element(ready).toBeInViewport(IN_VIEW);
}

async function expectPressedOnly(label: string | null) {
  for (const l of LABELS) {
    await expect
      .element(choiceButton(l))
      .toHaveAttribute("aria-pressed", String(l === label));
  }
}

const oddButton = (style: (el: Element) => string) =>
  oddOne(LABELS.map((l) => style(choiceButton(l).element())));

const decided = (
  actor: "agent" | "user",
  key: string | null,
  kind: RequestDecisionRow["kind"],
): RequestDecisionRow => ({
  idx: 1,
  actor,
  choice_key: key,
  kind,
  reason: null,
  note: null,
  decided_at: "2026-11-16T12:00:00Z",
  decided_turn: 1,
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("選択肢の無い依頼の「やった」", () => {
  beforeEach(() => {
    seeded();
  });

  it("押すと押した状態になって「完了」として保存され、もう一度押すと解除されて保存も消える", async () => {
    await openAnswer(doneButton());
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(doneButton());
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
    await vi.waitFor(() => {
      expect(saved()).toEqual({ key: null, kind: "completed" });
    });
    await userEvent.click(doneButton());
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "false");
    await vi.waitFor(() => {
      expect(saved()).toEqual({ key: null, kind: null });
    });
  });

  it("選択肢のボタンは出ない", async () => {
    await openAnswer(doneButton());
    await expect
      .element(page.getByRole("button", { name: /^(済ませた|直してほしい)/u }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "やった", exact: true }))
      .toBeVisible();
  });

  it("押すと、押す前と違う見た目になり、解除すると戻る", async () => {
    await openAnswer(doneButton());
    const look = () => {
      const s = getComputedStyle(doneButton().element());
      return `${s.backgroundColor}|${s.outlineStyle}`;
    };
    const before = look();
    await userEvent.click(doneButton());
    await expect.poll(look).not.toBe(before);
    await userEvent.click(doneButton());
    await expect.poll(look).toBe(before);
  });

  it("保存の応答を待つあいだも押した状態になっていて、応答が届いても変わらない", async () => {
    await openAnswer(doneButton());
    const release = holdWrites(fakeState.server, ["putDone"]);
    await userEvent.click(doneButton());
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
    expect(saved()).toEqual({ key: null, kind: null });
    release();
    await vi.waitFor(() => {
      expect(saved()).toEqual({ key: null, kind: "completed" });
    });
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
  });

  it("送っているあいだにもう一度押しても送られず、最初に押した「完了」が保存される", async () => {
    await openAnswer(doneButton());
    const release = holdWrites(fakeState.server, ["putDone"]);
    await userEvent.click(doneButton());
    // 次を押す前に押した状態を待つのは、AnswerCards.tsx が mutation の isPending で送っているあいだとして扱うのが、React が描き直した後のため。
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(doneButton());
    release();
    await vi.waitFor(() => {
      expect(saved()).toEqual({ key: null, kind: "completed" });
    });
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
  });

  it("送れなかったら押した状態を元に戻し、失敗の印を出し、次に送れたら印が消える", async () => {
    await openAnswer(doneButton());
    fakeState.server.failing.add("putDone");
    await userEvent.click(doneButton());
    await expect
      .element(page.getByRole("img", { name: "送れませんでした" }))
      .toBeVisible();
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "false");
    expect(saved()).toEqual({ key: null, kind: null });
    fakeState.server.failing.delete("putDone");
    await userEvent.click(doneButton());
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
    await expect
      .element(page.getByRole("img", { name: "送れませんでした" }))
      .not.toBeInTheDocument();
    await vi.waitFor(() => {
      expect(saved()).toEqual({ key: null, kind: "completed" });
    });
  });

  it("押した「やった」を解除すると、保存の応答を待つあいだも解除した状態になっていて、応答が届いても変わらない", async () => {
    await openAnswer(doneButton());
    await userEvent.click(doneButton());
    await vi.waitFor(() => {
      expect(saved().kind).toBe("completed");
    });
    const release = holdWrites(fakeState.server, ["putDone"]);
    await userEvent.click(doneButton());
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "false");
    expect(saved().kind).toBe("completed");
    release();
    await vi.waitFor(() => {
      expect(saved()).toEqual({ key: null, kind: null });
    });
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "false");
  });

  it("押した「やった」を解除して送れなかったら、押した状態に戻る", async () => {
    await openAnswer(doneButton());
    await userEvent.click(doneButton());
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
    await vi.waitFor(() => {
      expect(saved().kind).toBe("completed");
    });
    fakeState.server.failing.add("putDone");
    await userEvent.click(doneButton());
    await expect
      .element(page.getByRole("img", { name: "送れませんでした" }))
      .toBeVisible();
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
    expect(saved().kind).toBe("completed");
  });

  it("書き込む前に、読み直し中の古い中身を捨てるので、押した状態が古い中身で戻らない", async () => {
    await openAnswer(doneButton());
    const releaseLoad = holdLoad(fakeState.server, "s1");
    const releaseWrite = holdWrites(fakeState.server, ["putDone"]);
    // releaseLoad を releaseWrite より先に呼ぶので、returnToPage で起きる refetch は、putDone が保存する前の中身を返す。
    returnToPage();
    await userEvent.click(doneButton());
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
    releaseLoad();
    // releaseLoad の後の loadScreen の値が render されるのを待つため、続けて、putDone の保留中は何も起きない doneButton を押す。
    await userEvent.click(doneButton());
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
    releaseWrite();
    await vi.waitFor(() => {
      expect(saved().kind).toBe("completed");
    });
  });

  it("送っているあいだに画面に戻って保存より前の中身を読み直しても、応答が届くと押した状態になる", async () => {
    await openAnswer(doneButton());
    const release = holdWrites(fakeState.server, ["putDone"]);
    const releaseLoad = holdLoad(fakeState.server, "s1");
    await userEvent.click(doneButton());
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
    returnToPage();
    releaseLoad();
    // releaseLoad の後の loadScreen の値が render されるのを待つため、続けて、putDone の保留中は何も起きない doneButton を押す。
    await userEvent.click(doneButton());
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
    release();
    await vi.waitFor(() => {
      expect(saved().kind).toBe("completed");
    });
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
  });

  it("出し直されて押せない依頼の「やった」は、押せない", async () => {
    seeded({ editable: false });
    await openAnswer(doneButton());
    await expect.element(doneButton()).toBeDisabled();
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "false");
  });

  it("押せる依頼の「やった」は、押せる", async () => {
    await openAnswer(doneButton());
    await expect.element(doneButton()).toBeEnabled();
  });
});

describe("選択肢のある依頼", () => {
  beforeEach(() => {
    seeded({ choices: CHOICES });
  });

  it("「やった」は出ず、選択肢のボタンが並ぶ", async () => {
    await openAnswer();
    await expect.element(doneButton()).not.toBeInTheDocument();
    for (const l of LABELS) {
      await expect.element(choiceButton(l)).toBeVisible();
    }
    await expectPressedOnly(null);
  });

  it("押すと押した状態になり、押した選択肢のキーと種類が保存され、もう一度押すと解除される", async () => {
    await openAnswer();
    await userEvent.click(choiceButton("済ませた"));
    await expectPressedOnly("済ませた");
    await vi.waitFor(() => {
      expect(saved()).toEqual({ key: "done", kind: "completed" });
    });
    await userEvent.click(choiceButton("済ませた"));
    await expectPressedOnly(null);
    await vi.waitFor(() => {
      expect(saved()).toEqual({ key: null, kind: null });
    });
  });

  it("取り下げの選択肢を押しても、押した状態で出て、取り下げとして保存される", async () => {
    await openAnswer();
    await userEvent.click(choiceButton("直してほしい"));
    await expectPressedOnly("直してほしい");
    await vi.waitFor(() => {
      expect(saved()).toEqual({ key: "fix", kind: "withdrawn" });
    });
    await expectPressedOnly("直してほしい");
  });

  it("別の選択肢を押すと、押した状態がそちらへ移り、保存もそちらに替わる", async () => {
    await openAnswer();
    await userEvent.click(choiceButton("済ませた"));
    await expectPressedOnly("済ませた");
    await userEvent.click(choiceButton("分かりにくい"));
    await expectPressedOnly("分かりにくい");
    await vi.waitFor(() => {
      expect(saved()).toEqual({ key: "unclear", kind: "withdrawn" });
    });
  });

  it("押した選択肢は、ほかの選択肢と違う見た目になり、解除すると戻る", async () => {
    await openAnswer();
    await expect
      .poll(() => oddButton((el) => getComputedStyle(el).backgroundColor))
      .toBe(-1);
    await userEvent.click(choiceButton("直してほしい"));
    await expect
      .poll(() => oddButton((el) => getComputedStyle(el).backgroundColor))
      .toBe(1);
    await expect
      .poll(() => oddButton((el) => getComputedStyle(el).outlineStyle))
      .toBe(1);
    await userEvent.click(choiceButton("直してほしい"));
    await expect
      .poll(() => oddButton((el) => getComputedStyle(el).backgroundColor))
      .toBe(-1);
  });

  it("保存の応答を待つあいだも押した状態になっていて、応答が届いても変わらない", async () => {
    await openAnswer();
    const release = holdWrites(fakeState.server, ["putDone"]);
    await userEvent.click(choiceButton("直してほしい"));
    await expectPressedOnly("直してほしい");
    expect(saved()).toEqual({ key: null, kind: null });
    release();
    await vi.waitFor(() => {
      expect(saved()).toEqual({ key: "fix", kind: "withdrawn" });
    });
    await expectPressedOnly("直してほしい");
  });

  it("送っているあいだに別の選択肢を押しても送られず、最初に押したものが保存される", async () => {
    await openAnswer();
    const release = holdWrites(fakeState.server, ["putDone"]);
    await userEvent.click(choiceButton("済ませた"));
    await expectPressedOnly("済ませた");
    await userEvent.click(choiceButton("分かりにくい"));
    release();
    await vi.waitFor(() => {
      expect(saved()).toEqual({ key: "done", kind: "completed" });
    });
    await expectPressedOnly("済ませた");
  });

  it("送れなかったら押した状態を元に戻し、失敗の印を出し、次に送れたら印が消える", async () => {
    await openAnswer();
    fakeState.server.failing.add("putDone");
    await userEvent.click(choiceButton("済ませた"));
    await expect
      .element(page.getByRole("img", { name: "送れませんでした" }))
      .toBeVisible();
    await expectPressedOnly(null);
    expect(saved()).toEqual({ key: null, kind: null });
    fakeState.server.failing.delete("putDone");
    await userEvent.click(choiceButton("済ませた"));
    await expectPressedOnly("済ませた");
    await expect
      .element(page.getByRole("img", { name: "送れませんでした" }))
      .not.toBeInTheDocument();
  });

  it("前に押していたものがあれば、送れなかったとき、そちらの押した状態に戻る", async () => {
    await openAnswer();
    await userEvent.click(choiceButton("済ませた"));
    await vi.waitFor(() => {
      expect(saved().key).toBe("done");
    });
    fakeState.server.failing.add("putDone");
    await userEvent.click(choiceButton("分かりにくい"));
    await expect
      .element(page.getByRole("img", { name: "送れませんでした" }))
      .toBeVisible();
    await expectPressedOnly("済ませた");
  });

  it("書き込む前に、読み直し中の古い中身を捨てるので、押した状態が古い中身で戻らない", async () => {
    await openAnswer();
    const releaseLoad = holdLoad(fakeState.server, "s1");
    const releaseWrite = holdWrites(fakeState.server, ["putDone"]);
    returnToPage();
    await userEvent.click(choiceButton("済ませた"));
    await expectPressedOnly("済ませた");
    releaseLoad();
    // releaseLoad の後の loadScreen の値が render されるのを待つため、続けて、putDone の保留中は何も起きない「分かりにくい」を押す。
    await userEvent.click(choiceButton("分かりにくい"));
    await expectPressedOnly("済ませた");
    releaseWrite();
    await vi.waitFor(() => {
      expect(saved().key).toBe("done");
    });
  });

  it("出し直されて押せない依頼の選択肢は、どれも押せず、押した状態も出ない", async () => {
    seeded({ choices: CHOICES, editable: false });
    await openAnswer();
    for (const l of LABELS) {
      await expect.element(choiceButton(l)).toBeDisabled();
    }
    await expectPressedOnly(null);
  });

  it("おすすめの選択肢にだけ、星と、ほかと違う枠の色が付く", async () => {
    seeded({
      choices: CHOICES.map((c) => ({ ...c, recommended: c.key === "fix" })),
    });
    await openAnswer();
    await expect.element(choiceButton("直してほしい おすすめ")).toBeVisible();
    await expect
      .poll(
        () => page.getByRole("button", { name: /おすすめ/u }).elements().length,
      )
      .toBe(1);
    await expect
      .poll(() => oddButton((el) => getComputedStyle(el).borderTopColor))
      .toBe(1);
  });
});

describe("決着の付いた依頼（見る範囲 all）", () => {
  const openDecided = async (
    fields: Parameters<typeof request>[1],
    ready: () => ReturnType<typeof doneButton>,
  ) => {
    seeded(fields);
    await openScreen("/sessions/s1?tab=requests&scope=all");
    await deckIsReady(0, 2);
    await goToCard(0, 1, 2);
    await expect.element(ready()).toBeInViewport(IN_VIEW);
  };

  it("エージェントが決着を付けたものは、押した状態にせず、決着の印も出さない", async () => {
    await openDecided(
      { current: decided("agent", null, "completed") },
      doneButton,
    );
    await expect
      .element(page.getByText("completed", { exact: true }))
      .not.toBeInTheDocument();
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "false");
  });

  it("エージェントが取り下げた選択肢つきの依頼も、押した状態にせず、決着の印も出さない", async () => {
    await openDecided(
      { choices: CHOICES, current: decided("agent", "fix", "withdrawn") },
      () => choiceButton(LABELS[0]),
    );
    await expect
      .element(page.getByText("withdrawn", { exact: true }))
      .not.toBeInTheDocument();
    await expectPressedOnly(null);
  });

  it("ユーザーが決着を付けたものは、押した状態で出る", async () => {
    await openDecided(
      { current: decided("user", null, "completed") },
      doneButton,
    );
    await expect.element(doneButton()).toHaveAttribute("aria-pressed", "true");
  });
});
