// 上限の境界（ちょうど・1 つ超え）の入力は、数を書かず、shared/model/limits.ts の定数から作る。
import {
  ACTION_CARD_LIMITS,
  CARD_LIMITS,
  CHOICE_LIMITS,
  DIFF_LIMITS,
  IMAGE_LIMITS,
  IMAGE_RELAY_LIMITS,
  MAP_LIMITS,
  QUANTITY_LIMITS,
  QUESTION_MAX_LENGTH,
  TERM_LIMITS,
  TEXT_LIMITS,
  TITLE_MAX_LENGTH,
} from "../shared/model/limits";
import {
  ACTION_CREATE_EXAMPLE,
  PART_PAIRS,
  REQUEST_CREATE_EXAMPLE,
} from "../apps/api/src/mcp/examples";
import {
  ACTION,
  REQUEST,
  oneCard,
  AC,
  FIX,
  OK,
  PART_OF,
  RC,
  UPLOADED_IMAGE,
  action,
  cardsOf,
  chars,
  choicesOf,
  invalid,
  onePart,
  request,
  textCard,
  url,
  valid,
  type Case,
} from "./mcp-schema-cases-base";
import { OTHER_CASES } from "./mcp-schema-cases-other";

const actionCases: Case[] = [
  ...PART_PAIRS.map((pair) =>
    valid(AC, `the part shown for ${pair.show}`, onePart(pair.part)),
  ),
  valid(
    AC,
    "an image url at the limit",
    onePart({
      part: "image",
      images: [{ source_url: url(IMAGE_RELAY_LIMITS.urlMax) }],
    }),
  ),
  invalid(
    AC,
    "an image url over the limit",
    onePart({
      part: "image",
      images: [{ source_url: url(IMAGE_RELAY_LIMITS.urlMax + 1) }],
    }),
  ),
  invalid(
    AC,
    "an image id not matching the pattern",
    onePart({ part: "image", images: [{ image_id: "xyz" }] }),
  ),
  invalid(
    AC,
    "a quantity label over the limit",
    onePart({
      part: "quantity",
      view: "bars",
      items: [{ label: chars(QUANTITY_LIMITS.labelMax + 1), value: 1 }],
    }),
  ),
  invalid(
    AC,
    "a quantity unit over the limit",
    onePart({
      part: "quantity",
      view: "bars",
      unit: chars(QUANTITY_LIMITS.unitMax + 1),
      items: [{ label: "a", value: 1 }],
    }),
  ),
  invalid(
    AC,
    "a map place over the limit",
    onePart({ part: "map", mode: "place", q: chars(MAP_LIMITS.textMax + 1) }),
  ),
  valid(AC, "the smallest action", ACTION),
  valid(AC, "title at the limit", action({ title: chars(TITLE_MAX_LENGTH) })),
  invalid(
    AC,
    "title over the limit",
    action({ title: chars(TITLE_MAX_LENGTH + 1) }),
  ),
  valid(
    AC,
    "question at the limit",
    action({ question: chars(QUESTION_MAX_LENGTH) }),
  ),
  invalid(
    AC,
    "question over the limit",
    action({ question: chars(QUESTION_MAX_LENGTH + 1) }),
  ),
  invalid(AC, "missing title", action({ title: undefined })),
  invalid(AC, "missing on_ok", action({ on_ok: undefined })),
  invalid(AC, "unknown level", action({ ok_forecast: "huge" })),
  invalid(AC, "unknown top-level field", action({ steps: "x" })),
  valid(
    AC,
    "choices at the minimum",
    action({ choices: choicesOf(CHOICE_LIMITS.min) }),
  ),
  valid(
    AC,
    "choices at the maximum",
    action({ choices: choicesOf(CHOICE_LIMITS.max) }),
  ),
  invalid(
    AC,
    "choices under the minimum",
    action({ choices: choicesOf(CHOICE_LIMITS.min - 1) }),
  ),
  invalid(
    AC,
    "choices over the maximum",
    action({ choices: choicesOf(CHOICE_LIMITS.max + 1) }),
  ),
  invalid(
    AC,
    "choice label over the limit",
    action({
      choices: [{ ...OK, label: chars(CHOICE_LIMITS.labelMax + 1) }, FIX],
    }),
  ),
  invalid(
    AC,
    "choice kind of a request",
    action({ choices: [{ ...OK, kind: "completed" }, FIX] }),
  ),
  invalid(
    AC,
    "choice key not matching the pattern",
    action({ choices: [{ ...OK, key: "OK" }, FIX] }),
  ),
  invalid(
    AC,
    "choice without kind",
    action({ choices: [{ key: "ok", label: "ok" }, FIX] }),
  ),
  valid(
    AC,
    "a recommended choice",
    action({ choices: [{ ...OK, recommended: true }, FIX] }),
  ),
  valid(
    AC,
    "cards at the maximum",
    action({ cards: cardsOf(ACTION_CARD_LIMITS.max) }),
  ),
  invalid(
    AC,
    "cards over the maximum",
    action({ cards: cardsOf(ACTION_CARD_LIMITS.max + 1) }),
  ),
  invalid(AC, "card key not matching the pattern", oneCard(textCard("A"))),
  invalid(AC, "card without parts", oneCard({ key: "a", parts: [] })),
  valid(AC, "card title", oneCard({ ...textCard("a"), title: "Heading" })),
  valid(
    AC,
    "text with the longest body",
    onePart({ part: "text", body: chars(TEXT_LIMITS.max) }),
  ),
  invalid(
    AC,
    "text over the longest body",
    onePart({ part: "text", body: chars(TEXT_LIMITS.max + 1) }),
  ),
  valid(
    AC,
    "text with tone and icon notation",
    onePart({ part: "text", body: "a :tone[b]{key} :icon{name=clock}" }),
  ),
  valid(
    AC,
    "diff with the most lines",
    onePart({
      part: "diff",
      file: "a.ts",
      diff: Array.from({ length: DIFF_LIMITS.lines }, () => "+x").join("\n"),
    }),
  ),
  invalid(AC, "diff without file", onePart({ part: "diff", diff: "+x" })),
  valid(
    AC,
    "mermaid",
    onePart({ part: "mermaid", body: "flowchart TD\n  A --> B" }),
  ),
  valid(
    AC,
    "image with the most images",
    onePart({
      part: "image",
      images: Array.from({ length: IMAGE_LIMITS.perPart }, () => ({
        source_url: "https://example.com/a.png",
        caption: "c",
      })),
    }),
  ),
  invalid(
    AC,
    "image over the most images",
    onePart({
      part: "image",
      images: Array.from({ length: IMAGE_LIMITS.perPart + 1 }, () => ({
        source_url: "https://example.com/a.png",
      })),
    }),
  ),
  valid(
    AC,
    "image by id",
    onePart({ part: "image", images: [{ image_id: UPLOADED_IMAGE }] }),
  ),
  invalid(
    AC,
    "image with the old path field",
    onePart({ part: "image", images: [{ path: "a.png" }] }),
  ),
  valid(
    AC,
    "quantity with the most items and marks",
    onePart({
      part: "quantity",
      view: "bars",
      unit: "n",
      items: Array.from({ length: QUANTITY_LIMITS.items }, (_, i) => ({
        label: `l${i}`,
        value: i,
        tone: "problem",
      })),
      marks: Array.from({ length: QUANTITY_LIMITS.marks }, (_, i) => ({
        label: `m${i}`,
        value: i,
      })),
    }),
  ),
  invalid(
    AC,
    "quantity over the most items",
    onePart({
      part: "quantity",
      view: "bars",
      items: Array.from({ length: QUANTITY_LIMITS.items + 1 }, (_, i) => ({
        label: `l${i}`,
        value: i,
      })),
    }),
  ),
  invalid(
    AC,
    "quantity over the most marks",
    onePart({
      part: "quantity",
      view: "bars",
      items: [{ label: "a", value: 1 }],
      marks: Array.from({ length: QUANTITY_LIMITS.marks + 1 }, (_, i) => ({
        label: `m${i}`,
        value: i,
      })),
    }),
  ),
  invalid(
    AC,
    "quantity with a negative value",
    onePart({
      part: "quantity",
      view: "bars",
      items: [{ label: "a", value: -1 }],
    }),
  ),
  invalid(
    AC,
    "quantity with an unknown tone",
    onePart({
      part: "quantity",
      view: "bars",
      items: [{ label: "a", value: 1, tone: "loud" }],
    }),
  ),
  valid(
    AC,
    "map of a place",
    onePart({ part: "map", mode: "place", q: "Tokyo Station" }),
  ),
  valid(
    AC,
    "map of directions",
    onePart({
      part: "map",
      mode: "directions",
      origin: "A",
      destination: "B",
      travelmode: "walking",
    }),
  ),
  invalid(
    AC,
    "map of a place with an origin",
    onePart({ part: "map", mode: "place", q: "A", origin: "B" }),
  ),
  invalid(
    AC,
    "map with an unknown travel mode",
    onePart({
      part: "map",
      mode: "directions",
      origin: "A",
      destination: "B",
      travelmode: "flying",
    }),
  ),
  invalid(AC, "unknown part", onePart({ part: "video", body: "x" })),
  invalid(
    AC,
    "title on a part",
    onePart({ part: "text", body: "x", title: "t" }),
  ),
  valid(
    AC,
    "terms at the maximum",
    action({
      terms: Array.from({ length: TERM_LIMITS.perRegistration }, (_, i) => ({
        term: `w${i}`,
        body: "b",
      })),
    }),
  ),
  invalid(
    AC,
    "terms over the maximum",
    action({
      terms: Array.from(
        { length: TERM_LIMITS.perRegistration + 1 },
        (_, i) => ({ term: `w${i}`, body: "b" }),
      ),
    }),
  ),
  valid(AC, "a re-submission", {
    title: "t",
    ok_forecast: "high",
    need_forecast: "low",
    on_ok: "x",
    on_ng: "y",
    cards: [textCard("a")],
    replaces: { seq: 1, reason: "sent_back", note: "n" },
    order: ["a"],
  }),
  invalid(AC, "replaces without a reason", action({ replaces: { seq: 1 } })),
  invalid(
    AC,
    "replaces with seq 0",
    action({ replaces: { seq: 0, reason: "unneeded" } }),
  ),
  valid(AC, "resumes", action({ resumes: 1 })),
  invalid(AC, "resumes of 0", action({ resumes: 0 })),
];

const requestCases: Case[] = [
  valid(RC, "the smallest request", REQUEST),
  valid(
    RC,
    "choice, card title and replaces note",
    request({
      choices: [
        { key: "ok", label: "ok", recommended: true },
        { key: "no", label: "no", kind: "withdrawn", reason: "sent_back" },
      ],
      cards: [{ ...textCard("a"), title: "Heading" }],
      replaces: { seq: 1, reason: "unneeded", note: "n" },
    }),
  ),
  valid(
    RC,
    "a question and terms",
    request({ question: "q", terms: [{ term: "w", body: "b" }] }),
  ),
  invalid(RC, "missing title", {}),
  valid(
    RC,
    "a report with choices",
    request({
      type: "report",
      choices: [
        { key: "ok", label: "ok" },
        { key: "no", label: "no", kind: "withdrawn", reason: "sent_back" },
      ],
    }),
  ),
  invalid(RC, "unknown type", request({ type: "chore" })),
  valid(RC, "choices removed with null", request({ choices: null })),
  invalid(
    RC,
    "choice kind of an action",
    request({
      choices: [
        { key: "ok", label: "ok", kind: "approved" },
        { key: "no", label: "no" },
      ],
    }),
  ),
  valid(
    RC,
    "cards at the maximum",
    request({ cards: cardsOf(CARD_LIMITS.count) }),
  ),
  invalid(
    RC,
    "cards over the maximum",
    request({ cards: cardsOf(CARD_LIMITS.count + 1) }),
  ),
  invalid(RC, "the old steps field", request({ steps: "x" })),
  valid(
    RC,
    "a re-submission with order",
    request({
      replaces: { seq: 1, reason: "unneeded" },
      order: ["a"],
      cards: [textCard("a")],
    }),
  ),
];

const requestPartCases: Case[] = actionCases.flatMap((c) => {
  const part =
    typeof c.input === "object" && c.input !== null
      ? PART_OF.get(c.input)
      : undefined;
  return part === undefined
    ? []
    : [
        {
          ...c,
          tool: RC,
          input: request({ cards: [{ key: "a", parts: [part] }] }),
        },
      ];
});

const exampleCases: Case[] = [
  valid(AC, "the example in the description", ACTION_CREATE_EXAMPLE),
  valid(RC, "the example in the description", REQUEST_CREATE_EXAMPLE),
];

export const SCHEMA_AND_VALIDATOR: Case[] = [
  ...exampleCases,
  ...actionCases,
  ...requestCases,
  ...requestPartCases,
  ...OTHER_CASES,
];
