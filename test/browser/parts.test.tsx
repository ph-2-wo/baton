// CASES に mermaid の Part を入れないのは、render し終えるのを待てないため。
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeAll, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import type {
  CardContent,
  Part,
  QuantityItem,
  QuantityMark,
} from "../../shared/model/card";
import {
  DIFF_LIMITS,
  IMAGE_LIMITS,
  MAP_LIMITS,
  QUANTITY_LIMITS,
  TEXT_LIMITS,
} from "../../shared/model/limits";
import type { ScreenAction } from "../../shared/model/responses";
import { TONES } from "../../shared/tone";
import { ContentCard } from "../../apps/ui/client/src/Cards";
import "../../apps/ui/client/src/styles.css";
import { overflows, overlaps, tooWideInScrollers } from "./layout";

const fill = (s: string, n: number) =>
  Array.from(s.repeat(Math.ceil(n / Array.from(s).length)))
    .slice(0, n)
    .join("");

const JA = "読み込みにかかった時間の中央値と、圧縮した後の大きさを比べる。";
const WORD = "Internationalization";
const CARD_TITLE = fill(`${WORD}の設定を${JA}`, 50);

const body = (head: string) =>
  head + fill(JA, TEXT_LIMITS.max - Array.from(head).length);

const prose = body(
  [
    `## ${fill(`${WORD}${JA}`, 60)}`,
    "",
    fill(WORD, 200),
    "",
    `https://example.com/${fill("a-very-long-path-segment/", 180)}`,
    "",
    `- ${fill(JA, 80)}`,
    `  - \`${fill("const_internationalization_value", 120)}\``,
    "",
    `> ${fill(WORD, 120)}`,
    "",
    "```ts",
    fill(`const ${WORD}Configuration = load();`, 160),
    "```",
    "",
  ].join("\n"),
);

const table = (() => {
  const cols = 3;
  const row = (cell: string) =>
    `| ${Array.from({ length: cols }, () => cell).join(" | ")} |`;
  const lines = [
    row(fill(JA, 24)),
    row("---"),
    row(fill(`${WORD}${JA}`, 60)),
    row(fill(WORD, 60)),
  ];
  return body(`${lines.join("\n")}\n\n`);
})();

const tone = body(
  `${TONES.map((t) => `:tone[${fill(WORD, 60)}]{${t}}`).join(" ")}\n\n${TONES.map((t) => `（:tone[${fill(JA, 40)}]{${t}}）`).join("")}\n\n`,
);

const diff: Part = {
  part: "diff",
  file: `${fill(`src/${WORD.toLowerCase()}/configuration/`, 200)}.ts`,
  diff: Array.from({ length: DIFF_LIMITS.lines }, (_, i) => {
    if (i % 3 === 0) {
      return ` ${fill(`const ${WORD}${i} = `, 160)}`;
    }
    if (i % 3 === 1) {
      return `-${fill(`export const ${WORD}Value${i} = "${JA}"; `, 160)}`;
    }
    return `+${fill(`export const ${WORD}Value${i} = "${JA}${WORD}"; `, 160)}`;
  }).join("\n"),
};

const items = (
  values: number[],
  label: (i: number) => string,
): QuantityItem[] =>
  values.map((value, i) => ({
    label: label(i),
    value,
    ...(i % 5 === 4 ? {} : { tone: TONES[i % TONES.length] }),
  }));
const marks = (pairs: [string, number][]): QuantityMark[] =>
  pairs.map(([label, value]) => ({ label, value }));
const counting = (n: number, step: number) =>
  Array.from({ length: n }, (_, i) => (i + 1) * step);
const jaLabel = () => fill(JA, QUANTITY_LIMITS.labelMax);
const wordLabel = () => fill(WORD, QUANTITY_LIMITS.labelMax);
const WIDE_UNIT = fill("キロバイト（圧縮後）", QUANTITY_LIMITS.unitMax);

const quantity = (
  q: Omit<Extract<Part, { part: "quantity" }>, "part" | "view">,
): Part => ({ part: "quantity", view: "bars", ...q });

const QUANTITY: Record<string, Part> = {
  "quantity at the limits (Japanese labels, full-width unit)": quantity({
    unit: WIDE_UNIT,
    items: items(counting(QUANTITY_LIMITS.items, 100), jaLabel),
    marks: marks([
      [jaLabel(), 300],
      [jaLabel(), 600],
      [jaLabel(), 900],
    ]),
  }),
  "quantity at the limits (one long English word per label)": quantity({
    unit: fill("kilobytes", QUANTITY_LIMITS.unitMax),
    items: items(counting(QUANTITY_LIMITS.items, 100), wordLabel),
    marks: marks([
      [wordLabel(), 300],
      [wordLabel(), 600],
      [wordLabel(), 900],
    ]),
  }),
  "quantity with many-digit values": quantity({
    unit: WIDE_UNIT,
    items: items(counting(QUANTITY_LIMITS.items, 987_654_321_012), jaLabel),
    marks: marks([[jaLabel(), 4_000_000_000_000]]),
  }),
  "quantity with decimal values": quantity({
    unit: WIDE_UNIT,
    items: items([0.123, 0.456, 1.789, 12_345.678, 0.001], jaLabel),
    marks: marks([[jaLabel(), 6543.21]]),
  }),
  "quantity with nearby marks that label toward each other": quantity({
    unit: "行",
    items: items([120, 350], jaLabel),
    marks: marks([
      ["warn", 200],
      ["error", 300],
    ]),
  }),
  "quantity with marks near the edges": quantity({
    unit: WIDE_UNIT,
    items: items([1, 50, 100], jaLabel),
    marks: marks([
      [jaLabel(), 0],
      [jaLabel(), 97],
      [jaLabel(), 100],
    ]),
  }),
};

const image = (n: number): Part => ({
  part: "image",
  images: Array.from({ length: n }, (_, i) => ({
    image_id: String(i).padStart(32, "0"),
    caption: fill(`${WORD}${JA}`, 200),
  })),
});

const CASES: Record<string, CardContent> = {
  "text with long words, URLs, lists, and code": {
    title: CARD_TITLE,
    parts: [{ part: "text", body: prose }],
  },
  "text with a table": {
    title: CARD_TITLE,
    parts: [{ part: "text", body: table }],
  },
  "text with tone notation": {
    title: CARD_TITLE,
    parts: [{ part: "text", body: tone }],
  },
  "diff at the line limit": { title: CARD_TITLE, parts: [diff] },
  ...Object.fromEntries(
    Object.entries(QUANTITY).map(([name, p]) => [
      name,
      { title: CARD_TITLE, parts: [p] },
    ]),
  ),
  "one image with a long caption": { title: CARD_TITLE, parts: [image(1)] },
  "images at the limit with long captions": {
    title: CARD_TITLE,
    parts: [image(IMAGE_LIMITS.perPart)],
  },
  "map of a place": {
    title: CARD_TITLE,
    parts: [{ part: "map", mode: "place", q: fill(JA, MAP_LIMITS.textMax) }],
  },
  "map of directions": {
    title: CARD_TITLE,
    parts: [
      {
        part: "map",
        mode: "directions",
        origin: fill(JA, MAP_LIMITS.textMax),
        destination: fill(WORD, MAP_LIMITS.textMax),
        travelmode: "transit",
      },
    ],
  },
};

// ITEM の property を seq と chain から removed_cards までにするのは、ContentCard が読むのがそれだけのため。
const ITEM = {
  seq: 1,
  chain: [1],
  seen_through: 1,
  compared_with: null,
  changed_since_seen: [],
  older_cards: [],
  removed_cards: [],
} as unknown as ScreenAction;

// 画面の index.html と同じく body の直下に #root を置くのは、styles.css の html,body と #root の指定を効かせるため。
// 描いたものは、vitest-browser-react が次のテストの前に外す。
async function renderCard(content: CardContent): Promise<Element> {
  const host = document.createElement("div");
  host.id = "root";
  document.body.append(host);
  const card = {
    key: "c",
    card_id: 1,
    parts: content.parts.map((p) => p.part),
    changed: false,
    content,
  };
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <div className="deck">
        <div className="cards">
          <ContentCard
            sessionId="s"
            item={ITEM}
            itemRef={{ kind: "action", seq: 1 }}
            card={card}
            comment={{
              cardId: 1,
              label: "",
              hasComments: false,
              onOpen: () => {
                // 測るだけなので、コメントのシートは開かない。
              },
            }}
            near={false}
          />
        </div>
      </div>
    </QueryClientProvider>,
    { container: host },
  );
  await document.fonts.ready;
  // el を role でなく class で取るのは、レイアウトを測るテストは、測る範囲を class で決めてよいため。
  const el = host.querySelector(".card");
  if (el === null) {
    throw new Error("カードが描かれていない");
  }
  // 部品が描かれていなければ、測るものが無くて全部通ってしまう。
  for (const p of content.parts) {
    expect(el.querySelector(PART_ROOT[p.part])).not.toBeNull();
  }
  return el;
}

const PART_ROOT: Record<Part["part"], string> = {
  text: ".md",
  diff: ".dpart",
  mermaid: ".mermaid",
  image: ".imgs",
  quantity: ".qb",
  map: ".mapp",
};

describe.each([320, 375])("at %ipx wide", (width) => {
  beforeAll(async () => {
    await page.viewport(width, 720);
  });

  describe.each(Object.entries(CASES))("%s", (_, content) => {
    it("keeps every element's content within its width", async () => {
      expect(overflows(await renderCard(content))).toEqual([]);
    });

    it("fits each text-holding element within the visible width of a horizontal scroller", async () => {
      expect(tooWideInScrollers(await renderCard(content))).toEqual([]);
    });

    it("does not overlap absolutely positioned labels", async () => {
      expect(overlaps(await renderCard(content))).toEqual([]);
    });
  });
});
