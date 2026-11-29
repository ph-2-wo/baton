import { z } from "zod";
import { diffParts, type CardInput } from "./card";
import {
  anyValue,
  cardDiff,
  cardFile,
  cardText,
  cardTitle,
  textCardBody,
  unknownCardField,
} from "./card-fields";
import {
  DIFF_ADVICE,
  DIFF_LIMITS,
  KEY_PATTERN,
  LEGACY_CARD_PARTS,
} from "./limits";
import { partSchema } from "./part-schema";
import { firstDuplicate, keyString, strict } from "./validation";

const legacyCardSchema = z
  .looseObject(
    {
      key: keyString(`{field} must match /${KEY_PATTERN.source}/`),
      part: z.enum(LEGACY_CARD_PARTS, {
        error: `{field} must be one of ${LEGACY_CARD_PARTS.join(", ")}`,
      }),
    },
    { error: "{field} must be an object" },
  )
  .pipe(
    z.discriminatedUnion("part", [
      z.strictObject(
        {
          key: z.string(),
          part: z.literal("text"),
          title: anyValue,
          body: anyValue,
        },
        unknownCardField,
      ),
      z.strictObject(
        {
          key: z.string(),
          part: z.literal("diff"),
          file: anyValue,
          diff: anyValue,
        },
        unknownCardField,
      ),
      z.strictObject(
        {
          key: z.string(),
          part: z.literal("mermaid"),
          title: anyValue,
          body: anyValue,
        },
        unknownCardField,
      ),
    ]),
  )
  .pipe(
    z.discriminatedUnion("part", [
      z.object({
        key: z.string(),
        part: z.literal("text"),
        title: cardTitle,
        body: textCardBody,
      }),
      z.object({
        key: z.string(),
        part: z.literal("diff"),
        file: cardFile,
        diff: cardDiff,
      }),
      z.object({
        key: z.string(),
        part: z.literal("mermaid"),
        title: cardTitle,
        body: cardText,
      }),
    ]),
  )
  .transform((c): CardInput => {
    if (c.part === "diff") {
      return {
        key: c.key,
        parts: [{ part: "diff", file: c.file, diff: c.diff }],
      };
    }
    return {
      key: c.key,
      ...(c.title === undefined ? {} : { title: c.title }),
      parts: [{ part: c.part, body: c.body }],
    };
  });

const PARTS_REQUIRED = "{field} must be a non-empty array of parts";

const modernCardSchema = strict(
  {
    key: keyString(`{field} must match /${KEY_PATTERN.source}/`),
    title: cardTitle,
    parts: z
      .array(z.unknown(), { error: PARTS_REQUIRED })
      .min(1, { error: PARTS_REQUIRED })
      .pipe(z.array(partSchema)),
  },
  "{field} must be an object",
);

const isModernCard = (v: unknown) =>
  typeof v === "object" &&
  v !== null &&
  !Array.isArray(v) &&
  Object.hasOwn(v, "parts");
const cardSchema = z.unknown().transform((v, ctx): CardInput => {
  const r = (isModernCard(v) ? modernCardSchema : legacyCardSchema).safeParse(
    v,
  );
  if (r.success) {
    return r.data;
  }
  for (const issue of r.error.issues) {
    ctx.addIssue({ ...issue });
  }
  return z.NEVER;
});

// replaces の行のカードと合わせた後のカードと diff の Part の数の上限は、planCards がもう一度確かめる。
// なので、上限を変えるときは両方を見る。
export const cardsSchemaFor = (max: number, advice?: string) =>
  z
    .array(z.unknown(), { error: "cards must be an array" })
    .max(max, {
      error: (iss) =>
        `cards must have at most ${max} items (got ${Array.isArray(iss.input) ? iss.input.length : "?"})${advice ? `; ${advice}` : ""}`,
    })
    .pipe(z.array(cardSchema))
    .superRefine((cards, ctx) => {
      const dup = firstDuplicate(cards, (c) => c.key);
      if (dup) {
        ctx.addIssue({
          code: "custom",
          path: [dup.index, "key"],
          message: `{field} is duplicated: ${dup.item.key}`,
        });
      } else if (
        cards.reduce((n, c) => n + diffParts(c), 0) > DIFF_LIMITS.count
      ) {
        ctx.addIssue({
          code: "custom",
          message: `cards must have at most ${DIFF_LIMITS.count} diff parts; ${DIFF_ADVICE}`,
        });
      }
    });
