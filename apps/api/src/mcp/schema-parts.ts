// このファイルの JSON Schema はエージェントに入力の形を伝えるためのもので、値の検証は shared/model/ のスキーマが行う。
// 上限と列挙は、shared/model/ のスキーマと同じ shared/model/limits.ts の定数から作る。
// 英語で書き、カードに出る値の description には USER_LANGUAGE を入れる。
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import {
  CARD_PARTS,
  DIFF_LIMITS,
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
import { TONES } from "../../../../shared/tone";

export type Json = Record<string, unknown>;

export type InputSchema = Tool["inputSchema"];

export const USER_LANGUAGE = "Write it in the language the user writes in.";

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
    label: line(
      `Label of the bar, at most ${QUANTITY_LIMITS.labelMax} characters. ${USER_LANGUAGE}`,
      { maxLength: QUANTITY_LIMITS.labelMax },
    ),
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
    label: line(
      `Label of the reference line, at most ${QUANTITY_LIMITS.labelMax} characters. ${USER_LANGUAGE}`,
      { maxLength: QUANTITY_LIMITS.labelMax },
    ),
    value: { type: "number", minimum: 0, description: "Position of the line." },
  },
  ["label", "value"],
);

const PARTS: Json[] = [
  object(
    {
      part: literal("text"),
      body: string(
        `Markdown, at most ${TEXT_LIMITS.max} characters (a warning above ${TEXT_LIMITS.warn}). Notation :tone[...]{...} and :icon{...} is allowed. ${USER_LANGUAGE}`,
        { maxLength: TEXT_LIMITS.max },
      ),
    },
    ["part", "body"],
  ),
  object(
    {
      part: literal("diff"),
      file: line(
        "File or interface name shown above the diff, written as is (no notation).",
      ),
      diff: string(
        `Diff text, at most ${DIFF_LIMITS.lines} lines. Every line starts with one character: a space for an unchanged line, + for an added line, - for a removed line. No @@ lines and no ---/+++ headers.`,
      ),
    },
    ["part", "file", "diff"],
  ),
  object(
    {
      part: literal("mermaid"),
      body: string(
        `Mermaid code, drawn as a diagram on the screen. Use flowchart TD (the screen is tall). Node text is shown to the user. ${USER_LANGUAGE}`,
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
        description: `1 to ${IMAGE_LIMITS.perPart} images.`,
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
          q: line(
            `One place, written as a shop name or an address. At most ${MAP_LIMITS.textMax} characters.`,
            { maxLength: MAP_LIMITS.textMax },
          ),
        },
        ["part", "mode", "q"],
      ),
      object(
        {
          part: literal("map"),
          mode: literal("directions"),
          origin: line(
            `Start, written as a place name or an address. At most ${MAP_LIMITS.textMax} characters.`,
            { maxLength: MAP_LIMITS.textMax },
          ),
          destination: line(
            `End, written as a place name or an address. At most ${MAP_LIMITS.textMax} characters.`,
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
        description: `Parts shown in order. One of: ${CARD_PARTS.join(", ")}. One topic per card.`,
      },
    },
    ["key", "parts"],
  ),
});
