// BODY_LANG と LANG はどちらも ja なので、lang 属性の値ではどちらが付いたか分からず、BODY_LANG だけを vi.mock で別の値に差し替える。
// apps/ui/client/src/api を差し替えないのは、ここで render するコンポーネントは、render だけでは api を呼ばないため。
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { BODY_LANG } from "../../shared/body-lang";
import type { CardContent } from "../../shared/model/card";
import type { ScreenAction } from "../../shared/model/responses";
import { AnswerCard } from "../../apps/ui/client/src/AnswerCards";
import { CardShell, Spinner } from "../../apps/ui/client/src/CardShell";
import { Content } from "../../apps/ui/client/src/CardParts";
import { ContentCard, RemovedCard } from "../../apps/ui/client/src/Cards";
import { CommentSheet } from "../../apps/ui/client/src/CommentSheet";
import { FailMark } from "../../apps/ui/client/src/FailMark";
import { Rail } from "../../apps/ui/client/src/Rail";
import { ScreenHead } from "../../apps/ui/client/src/ScreenHead";
import type { ItemRow, Row } from "../../apps/ui/client/src/rows";
import "../../apps/ui/client/src/styles.css";
import { TermSheet } from "../../apps/ui/client/src/TermSheet";
import { LANG, text } from "../../apps/ui/client/src/text";
import { comment as commentRow, term } from "./gateway-seed";

vi.mock(import("../../shared/body-lang"), () => ({
  BODY_LANG: "xx" as never,
}));

const langOf = (el: Element) => el.closest("[lang]")?.getAttribute("lang");

const noop = () => {
  // このファイルのテストは、noop を渡した callback を呼ぶ操作をしない。
};
const comment = {
  cardId: 1,
  label: "",
  hasComments: false,
  onOpen: noop,
};

const withQueries = (children: ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>
    {children}
  </QueryClientProvider>
);

const ITEM = {
  seq: 1,
  chain: [1, 2],
  seen_through: 2,
  compared_with: null,
  changed_since_seen: [],
  older_cards: [],
  removed_cards: [],
} as unknown as ScreenAction;

const CONTENT: CardContent = {
  title: "見出しです",
  parts: [
    {
      part: "text",
      body: "本文です。 :icon{name=calendar}\n\n| 列 |\n| --- |\n| セルです |\n\n```\nnpm test\n```",
    },
    {
      part: "quantity",
      view: "bars",
      items: [{ label: "名前です", value: 3, tone: "problem" }],
    },
    {
      part: "image",
      images: [
        { image_id: "0".repeat(32), caption: "説明です" },
        { image_id: "1".repeat(32) },
      ],
    },
    { part: "map", mode: "place", q: "東京駅" },
  ],
};

const NOT_SENT = {
  sending: null,
  failedKey: null,
  choose: noop,
  markDone: noop,
};
const NO_EARLIER = { versions: [], error: null, retry: noop };

const renderContentCard = () =>
  render(
    withQueries(
      <ContentCard
        item={ITEM}
        base={undefined}
        foot={null}
        card={{
          key: "c",
          card_id: 1,
          parts: CONTENT.parts.map((p) => p.part),
          changed: false,
          content: CONTENT,
        }}
        comment={comment}
      />,
    ),
  );

describe("本文の言語と画面の言語", () => {
  it("2 つの値は、このテストでは違う値にしてある", () => {
    expect(BODY_LANG).not.toBe(LANG);
  });

  it("カードの見出し・本文・表・数量の名前・画像の説明は、本文の言語", async () => {
    await renderContentCard();
    const body = [
      page.getByRole("heading", { name: "見出しです" }),
      page.getByText("本文です。"),
      page.getByRole("cell", { name: "セルです" }),
      page.getByText("名前です"),
      page.getByText("説明です"),
      page.getByRole("img", { name: "説明です" }),
    ];
    for (const l of body) {
      await expect.element(l).toBeVisible();
      expect(langOf(l.element())).toBe(BODY_LANG);
    }
  });

  it("本文の中の画面の文字（コードのコピー・数量の印・拡大・地図を開く・名前の無い画像の説明）は、画面の言語", async () => {
    await renderContentCard();
    const screenWords = [
      page.getByRole("button", { name: text("markdown.copy") }),
      page.getByRole("img", { name: text("tone.problem") }),
      page.getByRole("img", { name: text("icon.calendar") }),
      page.getByRole("button", { name: text("images.zoom") }).first(),
      page.getByRole("link", {
        name: text("map.openWith", { name: text("map.google") }),
      }),
      page.getByRole("img", { name: text("images.alt", { n: 2 }) }),
    ];
    for (const l of screenWords) {
      await expect.element(l).toBeVisible();
      expect(langOf(l.element())).toBe(LANG);
    }
  });

  it("選択肢の名前と、ok なら・ng なら の文は本文の言語、おすすめの星と ok なら・ng なら の印は画面の言語", async () => {
    const row = {
      kind: "action",
      id: "action-1",
      label: "N1",
      item: {
        ...ITEM,
        editable: true,
        current: null,
        choices: [
          {
            key: "go",
            label: "進める",
            kind: "approved",
            reason: null,
            recommended: true,
          },
        ],
        on_ok: "進めた場合です",
        on_ng: "見送った場合です",
      },
    } as unknown as ItemRow;
    await render(
      withQueries(
        <AnswerCard
          row={row}
          base={undefined}
          foot={null}
          answer={NOT_SENT}
          comment={comment}
        />,
      ),
    );
    const body = [
      page.getByRole("button", { name: /^進める/u }),
      page.getByText("進めた場合です"),
      page.getByText("見送った場合です"),
    ];
    for (const l of body) {
      await expect.element(l).toBeVisible();
      expect(langOf(l.element())).toBe(BODY_LANG);
    }
    const screenWords = [
      page.getByRole("img", { name: text("answerCards.recommended") }),
      page.getByRole("img", { name: text("answerCards.ifOk") }),
      page.getByRole("img", { name: text("answerCards.ifNg") }),
    ];
    for (const l of screenWords) {
      await expect.element(l).toBeVisible();
      expect(langOf(l.element())).toBe(LANG);
    }
  });

  it("外したカードの跡の見出しは本文の言語", async () => {
    await render(
      withQueries(
        <RemovedCard
          item={ITEM}
          earlier={NO_EARLIER}
          foot={null}
          removed={{ key: "x", removed_in: 2, label: "外した見出し" } as never}
          open={false}
          onOpen={noop}
          onClose={noop}
        />,
      ),
    );
    const label = page.getByText("外した見出し");
    await expect.element(label).toBeVisible();
    expect(langOf(label.element())).toBe(BODY_LANG);
  });

  it("用語の説明のシートの言葉と説明は本文の言語、消すボタンは画面の言語", async () => {
    await render(
      withQueries(
        <TermSheet
          sessionId="s1"
          scope="open"
          target={{
            term: "言葉です",
            bodies: [term(1, "言葉です", "説明です")],
          }}
          onClose={noop}
        />,
      ),
    );
    const body = [page.getByText("言葉です"), page.getByText("説明です")];
    for (const l of body) {
      await expect.element(l).toBeVisible();
      expect(langOf(l.element())).toBe(BODY_LANG);
    }
    const remove = page.getByRole("button", { name: text("termSheet.remove") });
    await expect.element(remove).toBeVisible();
    expect(langOf(remove.element())).toBe(LANG);
  });
});

// HTML の特殊文字（<・&・"）を入れるのは、i18next の interpolation で辞書の文に埋め込んでも、要素にならず文字のまま出ることも確かめるため。
const CARD_NAME = `<strong>カード</strong> & "名前" &amp; です`;

describe("カードの外にある、エージェントが書いた見出し", () => {
  it("上の枠の題と答えは本文の言語", async () => {
    await render(
      <ScreenHead
        sessionId="cse_abcd"
        onExampleLimit={noop}
        loaded={{
          data: { workspace: "r", agent: null, place: null, examples: [] },
          scope: "open",
          error: null,
          onDropGone: noop,
          earlier: NO_EARLIER,
          row: {
            kind: "action",
            id: "action-1",
            label: "N1",
            forecast: null,
            q: "問いです",
            a: "答えです",
            item: null,
            cards: {},
          } as unknown as Row,
        }}
      />,
    );
    for (const l of [page.getByText("問いです"), page.getByText("答えです")]) {
      await expect.element(l).toBeVisible();
      expect(langOf(l.element())).toBe(BODY_LANG);
    }
  });

  it("左の一覧（レール）の項目の答えは本文の言語", async () => {
    await render(
      <Rail
        rows={
          [
            { id: "action-1", label: "N1", a: "一覧の答えです" },
          ] as unknown as Row[]
        }
        index={0}
        laneRef={{ current: null }}
        onOpen={noop}
        onGo={noop}
      />,
    );
    const a = page.getByText("一覧の答えです");
    expect(langOf(a.element())).toBe(BODY_LANG);
  });

  it("コメントのシートの宛先の題と、コメントの印のカードの名前は本文の言語", async () => {
    await render(
      withQueries(
        <CommentSheet
          sessionId="s1"
          scope="open"
          target={{
            ref: { kind: "action", seq: 9 },
            cardId: null,
            title: "N9 宛先の題です",
            cards: { 7: CARD_NAME },
          }}
          comments={[{ ...commentRow(500, 9, "コメントです"), card_id: 7 }]}
          templates={[]}
          draft=""
          setDraft={noop}
          forgetDraft={noop}
          onClose={noop}
        />,
      ),
    );
    for (const l of [
      page.getByText("N9 宛先の題です"),
      page.getByText(CARD_NAME),
    ]) {
      await expect.element(l).toBeVisible();
      expect(langOf(l.element())).toBe(BODY_LANG);
    }
    const time = page.getByText(CARD_NAME).element().closest("time");
    expect(time?.textContent).toBe(`2026-11-16 10:00 ・ ${CARD_NAME}`);
    expect(time?.querySelector("strong")).toBeNull();
  });
});

describe("本文の入れ物の中の、名前だけの画面の文字", () => {
  it("読み上げの名前を持つ要素は、どれも画面の言語に戻っている", async () => {
    const now: CardContent = {
      parts: [
        {
          part: "text",
          body: "今日は天気がとても良いです。\n\n```\nnpm test\n```",
        },
      ],
    };
    const before: CardContent = {
      parts: [
        { part: "text", body: "今日は天気がとても悪いです。" },
        { part: "image", images: [{ image_id: "0".repeat(32) }] },
      ],
    };
    const { container } = await render(
      <CardShell comment={null} stopKey="c">
        <Content c={now} before={before} />
        <Spinner />
        <FailMark label={text("answerCards.sendFailed")} />
      </CardShell>,
    );
    const names = [
      text("changed.previousSentence"),
      text("cardParts.partRemoved", { part: text("cardParts.partName.image") }),
      text("markdown.copy"),
      text("cardShell.loading"),
      text("answerCards.sendFailed"),
      "(status)",
    ];
    const found = Array.from(
      container.querySelectorAll(".cb [aria-label], .cb [role='status']"),
    );
    // 探したい要素が全部あること（空の走査で通らないように）。
    expect(
      found.map((el) => el.getAttribute("aria-label") ?? "(status)"),
    ).toEqual(expect.arrayContaining(names));
    for (const el of found) {
      expect(langOf(el), el.outerHTML).toBe(LANG);
    }
  });
});
