import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { GlossaryContext } from "../../apps/ui/client/src/Glossary";
import { queryClient } from "../../apps/ui/client/src/queries";
import type { Choice, DecisionRow } from "../../shared/model/actions";
import { cardOf, goToCard, openCards } from "./card-helpers";
import {
  fakeState,
  holdLoad,
  holdLoadReply,
  holdWrites,
  newServer,
  savedChoice,
} from "./gateway-fake";
import { action, bodyOf, term } from "./gateway-seed";
import { deckIsReady, IN_VIEW, oddOne } from "./lane-helpers";
import { openScreen, returnToPage } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const CHOICES: Choice[] = [
  {
    key: "all",
    label: "全部進める",
    kind: "approved",
    reason: null,
    recommended: false,
  },
  {
    key: "half",
    label: "半分だけ進める",
    kind: "approved",
    reason: null,
    recommended: false,
  },
  {
    key: "skip",
    label: "見送る",
    kind: "withdrawn",
    reason: "rejected",
    recommended: false,
  },
];
const LABELS = ["全部進める", "半分だけ進める", "見送る"] as const;

// おすすめの選択肢は、読み上げの名前の終わりに「おすすめ」が付くので、名前の頭で探す。
const choiceButton = (label: string) =>
  page.getByRole("button", { name: new RegExp(`^${label}`, "u") });
const seeded = (
  choices: Choice[] = CHOICES,
  fields: Parameters<typeof action>[1] = {},
) => {
  fakeState.server = newServer({
    actions: [action(1, { choices, ...fields })],
  });
};

async function openAnswer(wrap?: (children: ReactNode) => ReactNode) {
  await openCards(cardOf(bodyOf("action", 1)), {}, wrap);
  await deckIsReady(0, 2);
  await goToCard(0, 1, 2);
  await expect.element(choiceButton(LABELS[0])).toBeInViewport(IN_VIEW);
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
  kind: DecisionRow["kind"],
): DecisionRow => ({
  idx: 1,
  actor,
  choice_key: key,
  kind,
  reason: null,
  note: null,
  decided_at: "2026-11-16T12:00:00Z",
  decided_turn: 1,
});

beforeEach(() => {
  seeded();
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("選択肢を押す", () => {
  it("押すと押した状態になって保存され、もう一度押すと解除されて保存も消える", async () => {
    await openAnswer();
    await expectPressedOnly(null);
    await userEvent.click(choiceButton("半分だけ進める"));
    await expectPressedOnly("半分だけ進める");
    await vi.waitFor(() => {
      expect(savedChoice(fakeState.server, 1)).toBe("half");
    });
    await userEvent.click(choiceButton("半分だけ進める"));
    await expectPressedOnly(null);
    await vi.waitFor(() => {
      expect(savedChoice(fakeState.server, 1)).toBeNull();
    });
  });

  it("別の選択肢を押すと、押した状態がそちらへ移り、保存もそちらに替わる", async () => {
    await openAnswer();
    await userEvent.click(choiceButton("全部進める"));
    await expectPressedOnly("全部進める");
    await userEvent.click(choiceButton("見送る"));
    await expectPressedOnly("見送る");
    await vi.waitFor(() => {
      expect(savedChoice(fakeState.server, 1)).toBe("skip");
    });
  });

  it("押した選択肢は、ほかの選択肢と違う見た目になり、解除すると戻る", async () => {
    await openAnswer();
    await expect
      .poll(() => oddButton((el) => getComputedStyle(el).backgroundColor))
      .toBe(-1);
    await userEvent.click(choiceButton("半分だけ進める"));
    await expect
      .poll(() => oddButton((el) => getComputedStyle(el).backgroundColor))
      .toBe(1);
    await expect
      .poll(() => oddButton((el) => getComputedStyle(el).outlineStyle))
      .toBe(1);
    await userEvent.click(choiceButton("半分だけ進める"));
    await expect
      .poll(() => oddButton((el) => getComputedStyle(el).backgroundColor))
      .toBe(-1);
    await expect
      .poll(() => oddButton((el) => getComputedStyle(el).outlineStyle))
      .toBe(-1);
  });

  it("保存の応答を待つあいだも、押した状態になっていて、応答が届いても変わらない", async () => {
    await openAnswer();
    const release = holdWrites(fakeState.server, ["putChoice"]);
    await userEvent.click(choiceButton("全部進める"));
    await expectPressedOnly("全部進める");
    expect(savedChoice(fakeState.server, 1)).toBeNull();
    release();
    await vi.waitFor(() => {
      expect(savedChoice(fakeState.server, 1)).toBe("all");
    });
    await expectPressedOnly("全部進める");
  });

  it("送っているあいだに別の選択肢を押しても送られず、最初に押したものが保存される", async () => {
    await openAnswer();
    const release = holdWrites(fakeState.server, ["putChoice"]);
    await userEvent.click(choiceButton("全部進める"));
    // 「見送る」の前に aria-pressed を待つのは、AnswerCards.tsx が isPending を見るのが、React が re-render した後のため。
    await expectPressedOnly("全部進める");
    await userEvent.click(choiceButton("見送る"));
    release();
    await vi.waitFor(() => {
      expect(savedChoice(fakeState.server, 1)).toBe("all");
    });
    await expectPressedOnly("全部進める");
  });

  it("書き込む前に、読み直し中の古い中身を捨てるので、押した状態が古い中身で戻らない", async () => {
    await openAnswer();
    const releaseLoad = holdLoad(fakeState.server, "s1");
    const releaseWrite = holdWrites(fakeState.server, ["putChoice"]);
    // releaseLoad を releaseWrite より先に呼ぶので、returnToPage で起きる refetch は、putChoice が保存する前の中身を返す。
    returnToPage();
    await userEvent.click(choiceButton("全部進める"));
    await expectPressedOnly("全部進める");
    releaseLoad();
    // releaseLoad の後の loadScreen の値が render されるのを待つため、続けて、putChoice の保留中は何も起きない「見送る」を押す。
    await userEvent.click(choiceButton("見送る"));
    await expectPressedOnly("全部進める");
    releaseWrite();
    await vi.waitFor(() => {
      expect(savedChoice(fakeState.server, 1)).toBe("all");
    });
  });

  it("送っているあいだに画面に戻って保存より前の中身を読み直しても、応答が届くと押した状態になる", async () => {
    await openAnswer();
    const release = holdWrites(fakeState.server, ["putChoice"]);
    const releaseLoad = holdLoad(fakeState.server, "s1");
    await userEvent.click(choiceButton("全部進める"));
    await expectPressedOnly("全部進める");
    returnToPage();
    releaseLoad();
    // releaseLoad の後の loadScreen の値が render されるのを待つため、続けて、putChoice の保留中は何も起きない「見送る」を押す。
    await userEvent.click(choiceButton("見送る"));
    await expectPressedOnly("全部進める");
    release();
    await vi.waitFor(() => {
      expect(savedChoice(fakeState.server, 1)).toBe("all");
    });
    await expectPressedOnly("全部進める");
  });

  it("送っているあいだに読み直しが保存の前の中身を読み、応答の後にそれが着いても、押した状態が消えない", async () => {
    await openAnswer();
    const releaseWrite = holdWrites(fakeState.server, ["putChoice"]);
    const releaseReply = holdLoadReply(fakeState.server, "s1");
    await userEvent.click(choiceButton("全部進める"));
    await expectPressedOnly("全部進める");
    returnToPage();
    releaseWrite();
    await vi.waitFor(() => {
      expect(savedChoice(fakeState.server, 1)).toBe("all");
    });
    releaseReply();
    // releaseReply の後の loadScreen の値が render されるのを待つため、続けて「全部進める」を押し、savedChoice が null になるのを待つ。
    await userEvent.click(choiceButton("全部進める"));
    await vi.waitFor(() => {
      expect(savedChoice(fakeState.server, 1)).toBeNull();
    });
  });
});

describe("送れなかったとき", () => {
  it("押した状態を元に戻し、「送れませんでした」と理由を出す", async () => {
    await openAnswer();
    fakeState.server.failing.add("putChoice");
    await userEvent.click(choiceButton("全部進める"));
    await expect
      .element(page.getByRole("img", { name: "送れませんでした" }))
      .toBeVisible();
    await expectPressedOnly(null);
    expect(savedChoice(fakeState.server, 1)).toBeNull();
  });

  it("前に押していたものがあれば、そちらの押した状態に戻る", async () => {
    await openAnswer();
    await userEvent.click(choiceButton("全部進める"));
    await expectPressedOnly("全部進める");
    await vi.waitFor(() => {
      expect(savedChoice(fakeState.server, 1)).toBe("all");
    });
    fakeState.server.failing.add("putChoice");
    await userEvent.click(choiceButton("見送る"));
    await expect
      .element(page.getByRole("img", { name: "送れませんでした" }))
      .toBeVisible();
    await expectPressedOnly("全部進める");
    expect(savedChoice(fakeState.server, 1)).toBe("all");
  });

  it("次に送れたら、失敗の文言が消える", async () => {
    await openAnswer();
    fakeState.server.failing.add("putChoice");
    await userEvent.click(choiceButton("全部進める"));
    await expect
      .element(page.getByRole("img", { name: "送れませんでした" }))
      .toBeVisible();
    fakeState.server.failing.delete("putChoice");
    await userEvent.click(choiceButton("全部進める"));
    await expectPressedOnly("全部進める");
    await expect
      .element(page.getByRole("img", { name: "送れませんでした" }))
      .not.toBeInTheDocument();
    await vi.waitFor(() => {
      expect(savedChoice(fakeState.server, 1)).toBe("all");
    });
  });
});

describe("押せないとき・おすすめ", () => {
  it("出し直されて押せないアクションの選択肢は、どれも押せず、押した状態も出ない", async () => {
    seeded(CHOICES, { editable: false });
    await openAnswer();
    for (const l of LABELS) {
      await expect.element(choiceButton(l)).toBeDisabled();
    }
    await expectPressedOnly(null);
  });

  it("押せる選択肢は、どれも押せる", async () => {
    await openAnswer();
    for (const l of LABELS) {
      await expect.element(choiceButton(l)).toBeEnabled();
    }
  });

  it("おすすめの選択肢にだけ、星と、ほかと違う枠の色が付く", async () => {
    seeded(CHOICES.map((c) => ({ ...c, recommended: c.key === "half" })));
    await openAnswer();
    await expect.element(choiceButton("半分だけ進める おすすめ")).toBeVisible();
    await expect
      .poll(
        () => page.getByRole("button", { name: /おすすめ/u }).elements().length,
      )
      .toBe(1);
    await expect
      .poll(() => oddButton((el) => getComputedStyle(el).borderTopColor))
      .toBe(1);
  });

  it("おすすめが無ければ、枠の色はどれも同じ", async () => {
    await openAnswer();
    await expect
      .poll(() => oddButton((el) => getComputedStyle(el).borderTopColor))
      .toBe(-1);
  });
});

describe("ok なら・ng なら の文", () => {
  const value = {
    terms: new Map([["用語", [term(1, "用語", "説明")]]]),
    open: () => {
      // TermMark が出るかだけを確かめるので、open は呼ばれない。
    },
  };
  const withTerms = (children: ReactNode) => (
    <GlossaryContext value={value}>{children}</GlossaryContext>
  );
  const mark = () => page.getByRole("button", { name: "用語", exact: true });
  const okText = () => page.getByRole("definition").nth(0);
  const ngText = () => page.getByRole("definition").nth(1);

  it("ok なら の文と ng なら の文が、見出しと一緒に出る", async () => {
    seeded(CHOICES, { on_ok: "進めると A が出る", on_ng: "見送ると B が出る" });
    await openAnswer();
    await expect
      .element(page.getByRole("term").nth(0).getByRole("img"))
      .toHaveAccessibleName("ok なら");
    await expect
      .element(page.getByRole("term").nth(1).getByRole("img"))
      .toHaveAccessibleName("ng なら");
    await expect.element(okText()).toHaveTextContent("進めると A が出る");
    await expect.element(ngText()).toHaveTextContent("見送ると B が出る");
  });

  it("ok なら の文の用語集の言葉に印が付く", async () => {
    seeded(CHOICES, { on_ok: "用語を使って進める", on_ng: "見送る" });
    await openAnswer(withTerms);
    await expect
      .element(okText().getByRole("button", { name: "用語", exact: true }))
      .toBeVisible();
    await expect
      .element(ngText().getByRole("button", { name: "用語", exact: true }))
      .not.toBeInTheDocument();
  });

  it("ng なら の文にだけ言葉があれば、そちらに印が付く", async () => {
    seeded(CHOICES, { on_ok: "進める", on_ng: "用語を使って見送る" });
    await openAnswer(withTerms);
    await expect
      .element(ngText().getByRole("button", { name: "用語", exact: true }))
      .toBeVisible();
    await expect
      .element(okText().getByRole("button", { name: "用語", exact: true }))
      .not.toBeInTheDocument();
  });

  it("同じ言葉が両方の文にあっても、印は最初の1回だけ", async () => {
    seeded(CHOICES, {
      on_ok: "用語を使って進める",
      on_ng: "用語を使って見送る",
    });
    await openAnswer(withTerms);
    await expect.element(mark()).toBeVisible();
    await expect
      .element(okText().getByRole("button", { name: "用語", exact: true }))
      .toBeVisible();
    await expect
      .element(ngText().getByRole("button", { name: "用語", exact: true }))
      .not.toBeInTheDocument();
  });
});

// openDecided が ?scope=all で開くのは、決着の付いた ScreenAction が scope が open の loadScreen に入らないため。
describe("決着の付いたアクション（見る範囲 all）", () => {
  const openDecided = async (current: DecisionRow) => {
    seeded(CHOICES, { current });
    await openScreen("/sessions/s1?scope=all");
    await deckIsReady(0, 2);
    await goToCard(0, 1, 2);
    await expect.element(choiceButton(LABELS[0])).toBeInViewport(IN_VIEW);
  };

  it.each(["approved", "partially_approved", "withdrawn", "deferred"] as const)(
    "エージェントが決着を付けたものは、押した状態にせず、決着の印も出さない（%s）",
    async (kind) => {
      await openDecided(decided("agent", null, kind));
      await expectPressedOnly(null);
      await expect
        .element(page.getByText(kind, { exact: true }))
        .not.toBeInTheDocument();
    },
  );

  it("ユーザーが決着を付けたものは、押した状態で出る", async () => {
    await openDecided(decided("user", "half", "approved"));
    await expectPressedOnly("半分だけ進める");
  });
});
