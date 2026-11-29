import { z } from "zod";
import { checkNotation } from "./card-fields";
import { TERM_LIMITS, charLength } from "./limits";
import type { TermBodyInput, TermInput } from "./requests";
import {
  NOT_OBJECT,
  checkPlainLine,
  firstDuplicate,
  strict,
} from "./validation";

const TERM_MESSAGE = `{field} must be a single line of 1 to ${TERM_LIMITS.termMax} characters with no leading or trailing whitespace`;
export const termWord = z
  .string({ error: TERM_MESSAGE })
  .refine(
    (s) =>
      s.length > 0 &&
      s === s.trim() &&
      !/[\r\n\u{2028}\u{2029}]/u.test(s) &&
      charLength(s) <= TERM_LIMITS.termMax,
    { error: TERM_MESSAGE },
  )
  .superRefine(checkPlainLine);

const TERM_BODY_MESSAGE = `{field} must be a non-empty string of at most ${TERM_LIMITS.bodyMax} characters`;
const termBody = z
  .string({ error: TERM_BODY_MESSAGE })
  .refine((s) => s.trim().length > 0 && charLength(s) <= TERM_LIMITS.bodyMax, {
    error: TERM_BODY_MESSAGE,
  })
  .superRefine(checkNotation);

const termShape = { term: termWord, body: termBody };

export const termRequestSchema: z.ZodType<TermInput> = strict(
  termShape,
  NOT_OBJECT,
);

export const termBodyRequestSchema: z.ZodType<TermBodyInput> = strict(
  { body: termBody },
  NOT_OBJECT,
);

const termItemSchema = strict(termShape, "{field} must be an object");

const TERMS_COUNT = `{field} must be an array of at most ${TERM_LIMITS.perRegistration} terms; omit it when there is none`;

export const termsField = z
  .array(z.unknown(), { error: TERMS_COUNT })
  .max(TERM_LIMITS.perRegistration, { error: TERMS_COUNT })
  .pipe(z.array(termItemSchema))
  .superRefine((terms, ctx) => {
    const dup = firstDuplicate(terms, (t) => t.term);
    if (dup) {
      ctx.addIssue({
        code: "custom",
        path: [dup.index, "term"],
        message: `{field} is duplicated: ${dup.item.term}`,
      });
    }
  })
  .optional();
