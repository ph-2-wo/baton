// LEVELS・REASONS は、shared/store/schema-items.ts と schema-decisions.ts が CHECK 制約と列の型に使う。
// なので、変えるときは表を作り直す migration が要る（CONTRIBUTING.md）。

export const LEVELS = ["high", "mid", "low"] as const;
export type Level = (typeof LEVELS)[number];

export const REASONS = ["rejected", "sent_back", "unneeded"] as const;
export type Reason = (typeof REASONS)[number];

export const TITLE_MAX_LENGTH = 50;

export const TITLE_ADVICE = "put the explanation in a text card";

export const QUESTION_MAX_LENGTH = 80;

export const DIFF_LIMITS = { lines: 30, count: 5 } as const;

export const DIFF_ADVICE =
  "keep only the parts needed to decide on approval; if you cannot narrow them down, consider whether the action's scope is too large";

export const TEXT_LIMITS = { warn: 600, max: 1300 } as const;

export const TEXT_ADVICE =
  "split it into several text cards, one topic per card";

// warn と max の単位は、screenPx を 1 とする画面分。
// それ以外の値の単位は px。
export const CARD_HEIGHT = {
  screenPx: 513,
  warn: 2,
  max: 4,
  text: { char: 1.3, line: 11.5 },
  diff: { char: 0.8, line: 6, base: 20 },
  mermaid: 700,
  quantity: { item: 44, base: 16 },
  map: 270,
  image: { row: 180, single: 270 },
  partGap: 14,
} as const;

export const CARD_HEIGHT_ADVICE = "split the card by topic, one topic per card";

// データベースの CHECK 制約は CARD_PARTS を見ないので、CARD_PARTS に値を足すときに migration は要らない。
// CARD_PARTS に値を足すときは、apps/ui/client/src/CardParts.tsx の描き方も足す。
export const CARD_PARTS = [
  "text",
  "diff",
  "mermaid",
  "image",
  "quantity",
  "map",
] as const;
export type CardPart = (typeof CARD_PARTS)[number];

export const LEGACY_CARD_PARTS = ["text", "diff", "mermaid"] as const;

export const IMAGE_LIMITS = { bytes: 5 * 1024 * 1024, perPart: 8 } as const;

export const IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export const IMAGE_ID_PATTERN = /^[0-9a-f]{32}$/u;

export const IMAGE_UPLOAD_LIMITS = { ttlSeconds: 15 * 60 } as const;

// timeoutMs は、リダイレクトを追う分も含めて、origin server を待つ時間の上限。
export const IMAGE_RELAY_LIMITS = {
  urlMax: 2048,
  timeoutMs: 10_000,
  redirects: 3,
} as const;

// Wikimedia のサイトは、User-Agent ヘッダーの無いリクエストを 403 で断ることがある。
// 出典は Wikimedia Foundation User-Agent Policy。
// 連絡先は入れない。
export const RELAY_USER_AGENT = "baton-image-relay/1.0";

export const QUANTITY_VIEWS = ["bars"] as const;
export type QuantityView = (typeof QUANTITY_VIEWS)[number];

export const QUANTITY_LIMITS = {
  items: 12,
  marks: 3,
  labelMax: 40,
  unitMax: 10,
} as const;

export const MAP_MODES = ["place", "directions"] as const;

// 値は、Google の Maps URLs の travelmode と同じ語にする。
export const MAP_TRAVEL_MODES = [
  "walking",
  "driving",
  "transit",
  "bicycling",
] as const;
export type MapTravelMode = (typeof MAP_TRAVEL_MODES)[number];

export const MAP_LIMITS = { textMax: 200 } as const;

// CARD_LIMITS は UserRequest のカードの数の上限で、Action のカードの数の上限は ACTION_CARD_LIMITS。
export const CARD_LIMITS = { count: 12 } as const;

export const ACTION_CARD_LIMITS = { warn: 6, max: 10 } as const;

export const ACTION_CARD_ADVICE =
  "split the action by topic, one topic per action; put findings and finished work in a request with type report";

export const TERM_LIMITS = {
  termMax: 40,
  bodyMax: 600,
  perRegistration: 10,
} as const;

export const TERM_LOOKUP_LIMITS = { relatedPerWord: 10 } as const;

export const KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/u;

export const CHOICE_LIMITS = { min: 2, max: 4, labelMax: 30 } as const;

export const COMMENT_MAX_LENGTH = 2000;

export const COMMENT_TEMPLATE_MAX_LENGTH = 500;

export const COMMENT_TEMPLATE_MAX_COUNT = 100;

export const EXAMPLE_LIMITS = { marked: 30, picked: 3 } as const;

export const PENDING_LIMITS = { warn: 4, max: 5 } as const;

export const STALE_TURNS = 3;

// bytes は、turns.prompt に書く本文の UTF-8 の長さの上限。
// 文字列と行の長さを 2,000,000 bytes までに限るデータベースでも書けるように、同じ行の他の列の分を残す。
export const PROMPT_LIMITS = { bytes: 1_900_000 } as const;

// 上限の文字数と抜き出しの長さは、コードポイントで数え、書記素（Intl.Segmenter）では数えない。
// eslint-disable-next-line @typescript-eslint/no-misused-spread -- 上の数え方のために、文字列をコードポイントに分ける。
export const codePoints = (s: string) => [...s];

export const charLength = (s: string) => codePoints(s).length;
