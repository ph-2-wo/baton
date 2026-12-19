// このファイルの JSON Schema はエージェントに入力の形を伝えるためのもので、値の検証は shared/model/ のスキーマが行う。
// 上限と列挙は、shared/model/ のスキーマと同じ shared/model/limits.ts の定数から作る。
// 英語で書き、カードに出る値の description には USER_LANGUAGE を入れる。
// 部品ごとの書き方の規則（長さ・行数・本数の上限と書式）は、このファイルでなく、ツールの description（descriptions.ts）に置く。
// Codex は入力の JSON Schema が 5,000 バイトを超えると description を全部消すため。
// ここの description は、フィールドの意味と、その規則に無い補足だけを書く。
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import {
  CARD_PARTS,
  IMAGE_ID_PATTERN,
  IMAGE_LIMITS,
  IMAGE_RELAY_LIMITS,
  KEY_PATTERN,
  MAP_LIMITS,
  MAP_TRAVEL_MODES,
  QUANTITY_LIMITS,
  QUANTITY_VIEWS,
  TEXT_LIMITS,
} from "../../../../shared/model/limits";
import { ICONS } from "../../../../shared/notation";
import { TONES } from "../../../../shared/tone";

export type Json = Record<string, unknown>;

export type InputSchema = Tool["inputSchema"];

// 名前を普通の語に訳すと、読み手がその名前で調べられなくなる。
export const KEEP_NAMES =
  "Keep technical terms and names as they are, usually in English, even inside a sentence in another language (e.g. resource, request, storage); do not translate them into everyday words.";

export const USER_LANGUAGE = `Write it in the language the user writes in. ${KEEP_NAMES}`;

const NOTATION_FULL = [
  "Notation, which works only in this body, on_ok, on_ng and a glossary body (titles, labels and questions are shown as written):",
  `:tone[text]{name} marks text the user should look at. name is one of ${TONES.join(", ")} (problem: a problem; key: look here; ok: confirmed; unknown: not confirmed, a guess). Write the text inside [] and exactly one name inside {}. Use it sparingly.`,
  `:icon{name=clock} places an icon alone (no []). Names: ${ICONS.join(", ")}. The first four are the tone marks; to mean that, use :tone instead. Do not use icons as decoration.`,
  "Any other :word (10:30, key:value) is plain text. To show the notation itself, escape the colon (\\:tone) or put it in code. In JSON write \\\\:tone. A malformed notation is refused with the correct form.",
].join(" ");

export const NOTATION_SHORT = `May use :tone[text]{name} (name: ${TONES.join(", ")}) and :icon{name=...}, as in a text part's body.`;

export function object(
  properties: Record<string, object>,
  required: string[] = [],
): InputSchema {
  return {
    type: "object",
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
  };
}

export const string = (description: string, extra: Json = {}): Json => ({
  type: "string",
  description,
  ...extra,
});

const literal = (value: string): Json => ({
  type: "string",
  const: value,
});

export const line = (description: string, extra: Json = {}) =>
  string(`${description} A single line.`, { minLength: 1, ...extra });

const KEY_DESCRIPTION = `Name of the card, unique within the item. On a re-submission it pairs the card with the card of the same key in the previous version. Matches /${KEY_PATTERN.source}/.`;

const imageRef = object(
  {
    image_id: string(
      "Id of an image uploaded in this session (see image_upload_create). Give exactly one of image_id and source_url.",
      { pattern: IMAGE_ID_PATTERN.source },
    ),
    source_url: string(
      "URL of an image on the web (https, a host name, no port, no login). Give exactly one of image_id and source_url.",
      { maxLength: IMAGE_RELAY_LIMITS.urlMax },
    ),
    caption: line(`Caption shown under the image. ${USER_LANGUAGE}`),
  },
  [],
);

const quantityItem = object(
  {
    label: line(`Label of the bar. ${USER_LANGUAGE}`, {
      maxLength: QUANTITY_LIMITS.labelMax,
    }),
    value: {
      type: "number",
      minimum: 0,
      description: "Bar length. 0 or more.",
    },
    tone: {
      enum: [...TONES],
      description: "Highlights this bar. Omit for most bars.",
    },
  },
  ["label", "value"],
);

const quantityMark = object(
  {
    label: line(`Label of the reference line. ${USER_LANGUAGE}`, {
      maxLength: QUANTITY_LIMITS.labelMax,
    }),
    value: { type: "number", minimum: 0, description: "Position of the line." },
  },
  ["label", "value"],
);

const PARTS: Json[] = [
  object(
    {
      part: literal("text"),
      body: string(
        `Markdown. ${NOTATION_FULL} A single line break adds no space between topics. To name a topic, write its name in bold, a line break, then the text. ${USER_LANGUAGE}`,
        { maxLength: TEXT_LIMITS.max },
      ),
    },
    ["part", "body"],
  ),
  object(
    {
      part: literal("diff"),
      file: line(
        "File or interface name shown above the diff, written as is (no notation). Put each file or interface in one diff part.",
      ),
      diff: string(
        `Diff text. Show the whole of what changes. A line that moves elsewhere: end its - line with the place it leaves, for example " (from src/a.ts)", and put the + line for its new place directly under it.`,
      ),
    },
    ["part", "file", "diff"],
  ),
  object(
    {
      part: literal("mermaid"),
      body: string(
        `Mermaid code, drawn as a diagram on the screen. Node text is shown to the user. ${USER_LANGUAGE}`,
      ),
    },
    ["part", "body"],
  ),
  object(
    {
      part: literal("image"),
      images: {
        type: "array",
        minItems: 1,
        maxItems: IMAGE_LIMITS.perPart,
        items: imageRef,
        description: "Images shown in order.",
      },
    },
    ["part", "images"],
  ),
  object(
    {
      part: literal("quantity"),
      view: {
        enum: [...QUANTITY_VIEWS],
        description: "bars: horizontal bars on one scale.",
      },
      unit: line(
        `Unit shown after values, at most ${QUANTITY_LIMITS.unitMax} characters. Omit when there is none. ${USER_LANGUAGE}`,
        { maxLength: QUANTITY_LIMITS.unitMax },
      ),
      items: {
        type: "array",
        minItems: 1,
        maxItems: QUANTITY_LIMITS.items,
        items: quantityItem,
      },
      marks: {
        type: "array",
        minItems: 1,
        maxItems: QUANTITY_LIMITS.marks,
        items: quantityMark,
        description:
          "Reference values to compare the bars with. Omit when there is none.",
      },
    },
    ["part", "view", "items"],
  ),
  {
    oneOf: [
      object(
        {
          part: literal("map"),
          mode: literal("place"),
          q: line(`One place. At most ${MAP_LIMITS.textMax} characters.`, {
            maxLength: MAP_LIMITS.textMax,
          }),
        },
        ["part", "mode", "q"],
      ),
      object(
        {
          part: literal("map"),
          mode: literal("directions"),
          origin: line(
            `Start of the route. At most ${MAP_LIMITS.textMax} characters.`,
            { maxLength: MAP_LIMITS.textMax },
          ),
          destination: line(
            `End of the route. At most ${MAP_LIMITS.textMax} characters.`,
            { maxLength: MAP_LIMITS.textMax },
          ),
          travelmode: {
            enum: [...MAP_TRAVEL_MODES],
            description: "Omit when not needed.",
          },
        },
        ["part", "mode", "origin", "destination"],
      ),
    ],
  },
];

export const card = (max: number): Json => ({
  type: "array",
  maxItems: max,
  items: object(
    {
      key: string(KEY_DESCRIPTION, { pattern: KEY_PATTERN.source }),
      title: line(
        `Heading of the card. Omit when there is none. ${USER_LANGUAGE}`,
      ),
      parts: {
        type: "array",
        minItems: 1,
        items: { oneOf: PARTS },
        description: `Parts shown in order. One of: ${CARD_PARTS.join(", ")}. Parts have no title; put it on the card. A diagram or numbers complement the text and do not replace it.`,
      },
    },
    ["key", "parts"],
  ),
});
