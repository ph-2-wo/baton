// Host が開く時点の term と bodies を target に持ち続けるのは、Screen.tsx が TermSheet に渡す target も同じ持ち方のため。
import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render, cleanup } from "vitest-browser-react";
import { GlossaryContext } from "../../apps/ui/client/src/Glossary";
import { groupTerms } from "../../apps/ui/client/src/termPlan";
import { queryClient, useScreen } from "../../apps/ui/client/src/queries";
import "../../apps/ui/client/src/styles.css";
import { TermSheet, type OpenTerm } from "../../apps/ui/client/src/TermSheet";
import {
  deletedTermIds,
  fakeState,
  holdWrites,
  newServer,
  savedTermIds,
} from "./gateway-fake";
import { term } from "./gateway-seed";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const WORD = "用語";
// TermSheet を GlossaryContext の中に render するのは、TermSheet の中の body に TermMark が付かないことを確かめるため。
const glossary = {
  terms: new Map([[WORD, [term(1, WORD, "x")]]]),
  open: () => {
    // TermSheet の body に TermMark が付かないことを確かめるので、open は呼ばれない。
  },
};

function Host() {
  const { data } = useScreen("s1", "open");
  const [target, setTarget] = useState<OpenTerm | null>(null);
  if (!data) {
    return null;
  }
  return (
    <GlossaryContext value={glossary}>
      <button
        type="button"
        onClick={() => {
          const bodies = groupTerms(data.terms, "s1", data.workspace).get(WORD);
          if (bodies?.length) {
            setTarget({ term: WORD, bodies });
          }
        }}
      >
        開く
      </button>
      <TermSheet
        sessionId="s1"
        scope="open"
        target={target}
        onClose={() => {
          setTarget(null);
        }}
      />
    </GlossaryContext>
  );
}

const first = () => ({ ...term(1, WORD, "一つ目の説明です。") });
const second = () => ({
  ...term(2, WORD, "二つ目の説明です。"),
  workspace: "x/y",
  session_id: "other",
});

const sheet = () => page.getByRole("dialog", { name: WORD, exact: true });
const item = (text: string) =>
  sheet().getByRole("listitem").filter({ hasText: text });
const remove = (text: string) =>
  item(text).getByRole("button", { name: "消す", exact: true });
const restore = (text: string) =>
  item(text).getByRole("button", { name: "戻す", exact: true });
const removeFailed = (text: string) =>
  item(text).getByRole("button", { name: "消す。失敗しました", exact: true });
const restoreFailed = (text: string) =>
  item(text).getByRole("button", { name: "戻す。失敗しました", exact: true });
const FIRST = "一つ目の説明です。";
const SECOND = "二つ目の説明です。";
// 説明の本文の要素（.md）は role も accessible name も持たないので、getComputedStyle で読むためだけに class で取る。
const mdOf = (text: string) => {
  const md = item(text).element().querySelector(".md");
  if (md === null) {
    throw new Error("説明の本文が見つからない");
  }
  return md;
};
const look = (text: string) => {
  const s = getComputedStyle(mdOf(text));
  return `${s.opacity}|${s.textDecorationLine}`;
};

async function openSheet() {
  await render(
    <QueryClientProvider client={queryClient}>
      <Host />
    </QueryClientProvider>,
  );
  await userEvent.click(
    page.getByRole("button", { name: "開く", exact: true }),
  );
  await expect.element(sheet()).toBeVisible();
}

// シートにフォーカスが移る前に押した Escape キーは、テストを実行して見たときに効かなかったので、閉じるまで押し直す。
async function closeSheet() {
  await vi.waitFor(async () => {
    await userEvent.keyboard("{Escape}");
    expect(sheet().query()).toBeNull();
  });
}

beforeEach(() => {
  fakeState.server = newServer({ terms: [first(), second()] });
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("説明の表示", () => {
  it("見出しに言葉を出し、説明を全部、登録したリポジトリと一緒に並べる", async () => {
    await openSheet();
    await expect
      .element(sheet().getByRole("heading", { name: WORD }))
      .toBeVisible();
    await expect
      .element(item(FIRST).getByText("o/r", { exact: true }))
      .toBeVisible();
    await expect
      .element(item(SECOND).getByText("x/y", { exact: true }))
      .toBeVisible();
    await expect
      .poll(() => sheet().getByRole("listitem").elements().length)
      .toBe(2);
  });

  it("閉じているあいだは、シートが出ない", async () => {
    await render(
      <QueryClientProvider client={queryClient}>
        <Host />
      </QueryClientProvider>,
    );
    await expect
      .element(page.getByRole("button", { name: "開く", exact: true }))
      .toBeVisible();
    await expect.element(sheet()).not.toBeInTheDocument();
  });

  it("シートの中の説明に、用語集の言葉の印は付かない", async () => {
    fakeState.server = newServer({
      terms: [term(1, WORD, `${WORD}についての説明です。`)],
    });
    await openSheet();
    await expect.element(item("についての説明です。")).toBeVisible();
    await expect
      .element(sheet().getByRole("button", { name: WORD, exact: true }))
      .not.toBeInTheDocument();
  });

  it("消す・戻すのボタンは、押せる状態で出ている", async () => {
    await openSheet();
    await expect.element(remove(FIRST)).toBeEnabled();
    await expect.element(remove(SECOND)).toBeEnabled();
    await expect.element(restore(FIRST)).not.toBeInTheDocument();
  });
});

describe("消す・戻す", () => {
  it("消すを押すと、確認を出さずに、その場に薄く取り消し線で残り、保存されて、戻すが出る。ほかの説明は変わらない", async () => {
    await openSheet();
    await expect.poll(() => look(FIRST)).toBe(look(SECOND));
    await userEvent.click(remove(FIRST));
    await expect.element(restore(FIRST)).toBeVisible();
    await expect.element(remove(FIRST)).not.toBeInTheDocument();
    await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
    await expect
      .poll(() => sheet().getByRole("listitem").elements().length)
      .toBe(2);
    await expect.poll(() => look(FIRST)).not.toBe(look(SECOND));
    await expect.element(remove(SECOND)).toBeVisible();
    await vi.waitFor(() => {
      expect(savedTermIds(fakeState.server)).toEqual([2]);
      expect(deletedTermIds(fakeState.server)).toEqual([1]);
    });
  });

  it("戻すを押すと、見た目が元に戻り、保存も戻り、並びは変わらない", async () => {
    await openSheet();
    await userEvent.click(remove(FIRST));
    await expect.element(restore(FIRST)).toBeEnabled();
    await userEvent.click(restore(FIRST));
    await expect.element(remove(FIRST)).toBeVisible();
    await expect.element(restore(FIRST)).not.toBeInTheDocument();
    await expect.poll(() => look(FIRST)).toBe(look(SECOND));
    await vi.waitFor(() => {
      expect(savedTermIds(fakeState.server)).toEqual([1, 2]);
      expect(deletedTermIds(fakeState.server)).toEqual([]);
    });
    await expect
      .poll(() =>
        sheet()
          .getByRole("listitem")
          .elements()
          .map((el) => el.textContent.slice(0, 3)),
      )
      .toEqual(["一つ目", "二つ目"]);
  });

  it("送っているあいだは、その説明のボタンを押せず、ほかの説明は押せる。送り終えると押せる", async () => {
    await openSheet();
    const release = holdWrites(fakeState.server, ["deleteTermBody"]);
    await userEvent.click(remove(FIRST));
    await expect.element(restore(FIRST)).toBeDisabled();
    await expect.element(remove(SECOND)).toBeEnabled();
    expect(deletedTermIds(fakeState.server)).toEqual([]);
    release();
    await expect.element(restore(FIRST)).toBeEnabled();
    expect(deletedTermIds(fakeState.server)).toEqual([1]);
  });
});

describe("消せなかった・戻せなかったとき", () => {
  it("消せなかったら、消した状態を元に戻し、通信の失敗なら、そのボタンに失敗の印を付けて文は出さない。ほかの説明に印は付かない", async () => {
    await openSheet();
    fakeState.server.failing.add("deleteTermBody");
    await userEvent.click(remove(FIRST));
    await expect.element(removeFailed(FIRST)).toBeEnabled();
    await expect
      .element(
        removeFailed(FIRST).getByRole("img", { name: "消せませんでした" }),
      )
      .toBeVisible();
    await expect.element(remove(SECOND)).toBeEnabled();
    await expect.element(removeFailed(SECOND)).not.toBeInTheDocument();
    await expect
      .element(page.getByText("消せませんでした", { exact: false }))
      .not.toBeInTheDocument();
    await expect.element(restore(FIRST)).not.toBeInTheDocument();
    await expect.poll(() => look(FIRST)).toBe(look(SECOND));
    expect(savedTermIds(fakeState.server)).toEqual([1, 2]);
  });

  it("消そうとした説明が、別の端末でもう消えていたら、通信ではなく「もう消えています」と出す", async () => {
    await openSheet();
    fakeState.server.terms = fakeState.server.terms.filter((t) => t.id !== 1);
    await userEvent.click(remove(FIRST));
    await expect
      .element(page.getByText("この説明は、もう消えています"))
      .toBeVisible();
    await expect.element(remove(FIRST)).toBeEnabled();
    await expect.element(removeFailed(FIRST)).not.toBeInTheDocument();
  });

  it("戻せなかったら、消した状態のままにして、通信の失敗なら、そのボタンに失敗の印を付けて文は出さない", async () => {
    await openSheet();
    await userEvent.click(remove(FIRST));
    await expect.element(restore(FIRST)).toBeEnabled();
    fakeState.server.failing.add("restoreTermBody");
    await userEvent.click(restore(FIRST));
    await expect.element(restoreFailed(FIRST)).toBeEnabled();
    await expect
      .element(
        restoreFailed(FIRST).getByRole("img", { name: "戻せませんでした" }),
      )
      .toBeVisible();
    await expect
      .element(page.getByText("戻せませんでした", { exact: false }))
      .not.toBeInTheDocument();
    await expect.poll(() => look(FIRST)).not.toBe(look(SECOND));
    expect(deletedTermIds(fakeState.server)).toEqual([1]);
  });

  it("戻そうとした説明が、別の端末でもう無くなっていたら、通信ではなく「戻せる説明が見つかりませんでした」と出す", async () => {
    await openSheet();
    await userEvent.click(remove(FIRST));
    await expect.element(restore(FIRST)).toBeEnabled();
    fakeState.server.deletedTerms = [];
    await userEvent.click(restore(FIRST));
    await expect
      .element(page.getByText("戻せる説明が見つかりませんでした"))
      .toBeVisible();
    await expect.element(restore(FIRST)).toBeEnabled();
    await expect.element(restoreFailed(FIRST)).not.toBeInTheDocument();
  });

  it("消す・戻すが原因が分からない類（4xx で場面に無い種類）で失敗したら、短い文を出す", async () => {
    await openSheet();
    fakeState.server.failingWith.set("deleteTermBody", {
      status: 400,
      code: "invalid_value",
    });
    await userEvent.click(remove(FIRST));
    await expect
      .element(page.getByText("消せませんでした", { exact: true }))
      .toBeVisible();
    await expect.element(removeFailed(FIRST)).not.toBeInTheDocument();
  });

  it.each([
    [
      "もう無い類",
      { status: 404, code: "term_not_found" },
      "この説明は、もう消えています",
    ],
    [
      "原因が分からない類",
      { status: 400, code: "invalid_value" },
      "消せませんでした",
    ],
  ] as const)(
    "通信の失敗で印が付いた後、同じ説明の消すが%sで失敗したら、印が外れて文が出る",
    async (_kind, failure, message) => {
      await openSheet();
      fakeState.server.failing.add("deleteTermBody");
      await userEvent.click(remove(FIRST));
      await expect.element(removeFailed(FIRST)).toBeEnabled();
      fakeState.server.failing.delete("deleteTermBody");
      fakeState.server.failingWith.set("deleteTermBody", failure);
      await userEvent.click(removeFailed(FIRST));
      await expect
        .element(page.getByText(message, { exact: true }))
        .toBeVisible();
      await expect.element(removeFailed(FIRST)).not.toBeInTheDocument();
      await expect.element(remove(FIRST)).toBeEnabled();
    },
  );

  it("戻すが原因が分からない類（4xx で場面に無い種類）で失敗したら、短い文を出す", async () => {
    await openSheet();
    await userEvent.click(remove(FIRST));
    await expect.element(restore(FIRST)).toBeEnabled();
    fakeState.server.failingWith.set("restoreTermBody", {
      status: 400,
      code: "invalid_value",
    });
    await userEvent.click(restore(FIRST));
    await expect
      .element(page.getByText("戻せませんでした", { exact: true }))
      .toBeVisible();
    await expect.element(restoreFailed(FIRST)).not.toBeInTheDocument();
    await expect.element(restore(FIRST)).toBeEnabled();
  });

  it("次に押したとき、前の失敗の文言が消える", async () => {
    await openSheet();
    fakeState.server.failingWith.set("deleteTermBody", {
      status: 400,
      code: "invalid_value",
    });
    await userEvent.click(remove(FIRST));
    await expect
      .element(page.getByText("消せませんでした", { exact: true }))
      .toBeVisible();
    fakeState.server.failingWith.delete("deleteTermBody");
    await userEvent.click(remove(FIRST));
    await expect.element(restore(FIRST)).toBeVisible();
    await expect
      .element(page.getByText("消せませんでした", { exact: true }))
      .not.toBeInTheDocument();
  });

  it("同じ説明の消すが次に成功したら、失敗の印が外れる", async () => {
    await openSheet();
    fakeState.server.failing.add("deleteTermBody");
    await userEvent.click(remove(FIRST));
    await expect.element(removeFailed(FIRST)).toBeEnabled();
    fakeState.server.failing.delete("deleteTermBody");
    await userEvent.click(removeFailed(FIRST));
    await expect.element(restore(FIRST)).toBeVisible();
    await expect.element(restoreFailed(FIRST)).not.toBeInTheDocument();
    await expect.element(removeFailed(FIRST)).not.toBeInTheDocument();
  });

  it("同じ説明の戻すが次に成功したら、失敗の印が外れる", async () => {
    await openSheet();
    await userEvent.click(remove(FIRST));
    await expect.element(restore(FIRST)).toBeEnabled();
    fakeState.server.failing.add("restoreTermBody");
    await userEvent.click(restore(FIRST));
    await expect.element(restoreFailed(FIRST)).toBeEnabled();
    fakeState.server.failing.delete("restoreTermBody");
    await userEvent.click(restoreFailed(FIRST));
    await expect.element(remove(FIRST)).toBeVisible();
    await expect.element(restoreFailed(FIRST)).not.toBeInTheDocument();
  });
});

describe("開き直す・閉じる", () => {
  it("閉じるつなぎが親に届き、シートが閉じて、開くを押すと開き直す", async () => {
    await openSheet();
    await closeSheet();
    await userEvent.click(
      page.getByRole("button", { name: "開く", exact: true }),
    );
    await expect.element(sheet()).toBeVisible();
    await expect.element(item(FIRST)).toBeVisible();
  });

  it("開き直すと、前に消した印と失敗の印が消えて、説明がそのまま出る", async () => {
    await openSheet();
    await userEvent.click(remove(FIRST));
    await expect.element(restore(FIRST)).toBeEnabled();
    fakeState.server.failing.add("restoreTermBody");
    await userEvent.click(restore(FIRST));
    await expect.element(restoreFailed(FIRST)).toBeEnabled();
    await closeSheet();
    const { server } = fakeState;
    server.terms = [...server.terms, ...server.deletedTerms];
    server.deletedTerms = [];
    await queryClient.refetchQueries({ queryKey: ["screen"] });
    await userEvent.click(
      page.getByRole("button", { name: "開く", exact: true }),
    );
    await expect.element(sheet()).toBeVisible();
    await expect.element(remove(FIRST)).toBeVisible();
    await expect.poll(() => look(FIRST)).toBe(look(SECOND));
    await expect.element(removeFailed(FIRST)).not.toBeInTheDocument();
    await expect.element(restoreFailed(FIRST)).not.toBeInTheDocument();
  });
});
