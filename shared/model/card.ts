// apps/ui/client のバンドルからも読むので、zod を読まない。
import { plainText } from "../markdown";
import type { Tone } from "../tone";
import { codePoints, type MapTravelMode, type QuantityView } from "./limits";

export type ImageRef = {
  caption?: string | undefined;
} & (
  | { image_id: string; source_url?: undefined }
  | { source_url: string; image_id?: undefined }
);

export interface QuantityItem {
  label: string;
  value: number;
  tone?: Tone | undefined;
}

export interface QuantityMark {
  label: string;
  value: number;
}

export type Part =
  | { part: "text"; body: string }
  | { part: "diff"; file: string; diff: string }
  | { part: "mermaid"; body: string }
  | { part: "image"; images: ImageRef[] }
  | {
      part: "quantity";
      view: QuantityView;
      unit?: string | undefined;
      items: QuantityItem[];
      marks?: QuantityMark[] | undefined;
    }
  | { part: "map"; mode: "place"; q: string }
  | {
      part: "map";
      mode: "directions";
      origin: string;
      destination: string;
      travelmode?: MapTravelMode | undefined;
    };

export interface CardContent {
  title?: string | undefined;
  parts: Part[];
}

export type CardInput = { key: string } & CardContent;

// eslint-disable-next-line max-lines-per-function -- 部品の種類ごとの switch で、分けると種類ごとの関数が並ぶだけになる
function partJson(p: Part): Part {
  switch (p.part) {
    case "text":
    case "mermaid":
      return { part: p.part, body: p.body };
    case "diff":
      return { part: "diff", file: p.file, diff: p.diff };
    case "image":
      return {
        part: "image",
        images: p.images.map((i) => ({
          ...(i.image_id === undefined
            ? { source_url: i.source_url }
            : { image_id: i.image_id }),
          ...(i.caption === undefined ? {} : { caption: i.caption }),
        })),
      };
    case "quantity":
      return {
        part: "quantity",
        view: p.view,
        ...(p.unit === undefined ? {} : { unit: p.unit }),
        items: p.items.map((i) => ({
          label: i.label,
          value: i.value,
          ...(i.tone === undefined ? {} : { tone: i.tone }),
        })),
        ...(p.marks === undefined
          ? {}
          : {
              marks: p.marks.map((m) => ({ label: m.label, value: m.value })),
            }),
      };
    case "map":
      return p.mode === "place"
        ? { part: "map", mode: "place", q: p.q }
        : {
            part: "map",
            mode: "directions",
            origin: p.origin,
            destination: p.destination,
            ...(p.travelmode === undefined ? {} : { travelmode: p.travelmode }),
          };
  }
}

// 前のバージョンのカードと同じかを cards.body の文字列で比べるので、項目の並びを固定して作る。
export function cardBody(c: CardContent): string {
  return JSON.stringify({
    ...(c.title === undefined ? {} : { title: c.title }),
    parts: c.parts.map(partJson),
  });
}

export function cardContent(body: string): CardContent {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- cards.body は、登録のバリデーションを通った JSON だけが入っている。
  const o = JSON.parse(body) as { title?: string; parts?: Part[] };
  return {
    ...(o.title === undefined ? {} : { title: o.title }),
    parts: o.parts ?? [],
  };
}

export function cardLabel(c: CardContent): string | undefined {
  if (c.title !== undefined) {
    return c.title;
  }
  const first = c.parts[0];
  return first?.part === "diff" ? first.file : undefined;
}

export const CARD_NAME_EXCERPT = 30;
// cardName は画面のデータを返すたびに removed_cards の数だけ呼ばれるので、body の先頭の CARD_NAME_SOURCE 字だけを読む。
// CARD_NAME_SOURCE は、Markdown の記号と text directive を除いても CARD_NAME_EXCERPT 字が残る長さにする。
// CARD_NAME_SOURCE 字で切った所をまたぐ Markdown の記号は、記号のまま残ることがある。
const CARD_NAME_SOURCE = CARD_NAME_EXCERPT * 8;

export function cardName(c: CardContent): string | undefined {
  const label = cardLabel(c);
  if (label) {
    return label;
  }
  const first = c.parts.find((p) => p.part === "text" || p.part === "mermaid");
  if (first === undefined) {
    return undefined;
  }
  // mermaid の本文は Markdown でないので、plainText に通さない。
  const body =
    first.part === "text"
      ? plainText(codePoints(first.body).slice(0, CARD_NAME_SOURCE).join(""))
      : first.body;
  const head = codePoints(body.replaceAll(/\s+/gu, " ").trim())
    .slice(0, CARD_NAME_EXCERPT)
    .join("");
  return head === "" ? undefined : head;
}

export const diffParts = (c: CardContent) =>
  c.parts.filter((p) => p.part === "diff").length;

export const imageIds = (c: CardContent) =>
  c.parts.flatMap((p) =>
    p.part === "image"
      ? p.images.flatMap((i) => (i.image_id === undefined ? [] : [i.image_id]))
      : [],
  );
