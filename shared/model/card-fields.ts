import { z } from "zod";
import { diffLines } from "../diff";
import { findBadNotation } from "../notation";
import {
  DIFF_ADVICE,
  DIFF_LIMITS,
  TEXT_ADVICE,
  TEXT_LIMITS,
  charLength,
} from "./limits";
import {
  checkPlainLine,
  firstOf,
  line,
  text,
  unknownField,
} from "./validation";

export const cardTitle = line(
  "{field} must be a non-empty single line; omit it when there is none",
).optional();
export const cardText = text("{field} must be a non-empty string");
export const textCardBody = cardText.superRefine((body, ctx) => {
  const n = charLength(body);
  if (n > TEXT_LIMITS.max) {
    ctx.addIssue({
      code: "custom",
      message: `{field} must be at most ${TEXT_LIMITS.max} characters (got ${n}); ${TEXT_ADVICE}`,
    });
    return;
  }
  checkNotation(body, ctx);
});

const NOTATION_EXCERPT = 40;
function excerpt(s: string, keepEnd: boolean): string {
  const chars = Array.from(s);
  if (chars.length <= NOTATION_EXCERPT) {
    return s;
  }
  if (!keepEnd) {
    return `${chars.slice(0, NOTATION_EXCERPT).join("")}…`;
  }
  const half = NOTATION_EXCERPT / 2;
  return `${chars.slice(0, half).join("")}…${chars.slice(-half).join("")}`;
}

const NOTATION_ADVICE =
  "to show it as plain text, escape the colon as \\:; to show it as code, wrap it in ``` fences";

export function checkNotation(source: string, ctx: z.RefinementCtx) {
  const bad = findBadNotation(source);
  if (bad) {
    ctx.addIssue({
      code: "custom",
      message: `{field} has ${excerpt(bad.source, bad.keepEnd === true)}: ${bad.reason}${bad.escape ? `; ${NOTATION_ADVICE}` : ""}`,
    });
  }
}

export const cardFile = cardText.superRefine(checkPlainLine);

export const cardDiff = cardText.superRefine((diff, ctx) => {
  const split = diffLines(diff);
  const bad = split.findIndex((l) => l !== "" && !/^[ +-]/u.test(l));
  if (bad !== -1) {
    ctx.addIssue({
      code: "custom",
      message: `{field} line ${bad + 1} must start with " ", "+" or "-"; prefix unchanged lines with one space and do not write @@ lines`,
    });
  } else if (split.length > DIFF_LIMITS.lines) {
    ctx.addIssue({
      code: "custom",
      message: `{field} must be at most ${DIFF_LIMITS.lines} lines (got ${split.length}); ${DIFF_ADVICE}`,
    });
  }
});

export const unknownCardField = {
  error: (iss: z.core.$ZodRawIssue) =>
    iss.code === "unrecognized_keys"
      ? unknownField(firstOf(iss.keys))
      : undefined,
};
export const anyValue = z.unknown().optional();
