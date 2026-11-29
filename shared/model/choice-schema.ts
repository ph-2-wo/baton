import { z } from "zod";
import type { Choice, RequestChoice } from "./actions";
import { CHOICE_LIMITS, KEY_PATTERN, REASONS } from "./limits";
import {
  firstDuplicate,
  keyString,
  reason,
  shortLine,
  strict,
} from "./validation";

const choiceBase = {
  key: keyString(`{field} must match /${KEY_PATTERN.source}/`),
  label: shortLine(
    CHOICE_LIMITS.labelMax,
    `{field} must be a single line of at most ${CHOICE_LIMITS.labelMax} characters`,
  ),
  recommended: z.boolean({ error: "{field} must be a boolean" }).optional(),
};

const choiceSchema = strict(
  {
    ...choiceBase,
    kind: z.unknown().optional(),
    reason: z.unknown().optional(),
  },
  "{field} must be an object",
)
  .pipe(
    z.discriminatedUnion(
      "kind",
      [
        z.object({
          key: z.string(),
          label: z.string(),
          recommended: z.boolean().optional(),
          kind: z.literal("approved"),
          reason: z
            .undefined({
              error: "{field} is only accepted with kind withdrawn",
            })
            .optional(),
        }),
        z.object({
          key: z.string(),
          label: z.string(),
          recommended: z.boolean().optional(),
          kind: z.literal("withdrawn"),
          reason: reason(`{field} must be one of ${REASONS.join(", ")}`),
        }),
      ],
      { error: "{field} must be approved or withdrawn" },
    ),
  )
  .transform((c): Choice =>
    c.kind === "approved"
      ? {
          key: c.key,
          label: c.label,
          kind: "approved",
          reason: null,
          recommended: c.recommended === true,
        }
      : {
          key: c.key,
          label: c.label,
          kind: "withdrawn",
          reason: c.reason,
          recommended: c.recommended === true,
        },
  );

function choiceList<T extends { key: string; recommended?: boolean }>(
  item: z.ZodType<T>,
  omitted: string,
) {
  const count = `choices must have ${CHOICE_LIMITS.min} to ${CHOICE_LIMITS.max} items; ${omitted}`;
  return z
    .array(z.unknown(), { error: count })
    .min(CHOICE_LIMITS.min, { error: count })
    .max(CHOICE_LIMITS.max, { error: count })
    .pipe(z.array(item))
    .superRefine((choices, ctx) => {
      const dup = firstDuplicate(choices, (c) => c.key);
      if (dup) {
        ctx.addIssue({
          code: "custom",
          path: [dup.index, "key"],
          message: `{field} is duplicated: ${dup.item.key}`,
        });
      } else if (choices.filter((c) => c.recommended).length > 1) {
        ctx.addIssue({
          code: "custom",
          message: "at most one choice can be recommended",
        });
      }
    });
}

export const choicesSchema = choiceList(
  choiceSchema,
  "write them for each action",
);

const requestChoiceSchema = strict(
  {
    ...choiceBase,
    kind: z.unknown().optional(),
    reason: z.unknown().optional(),
  },
  "{field} must be an object",
)
  .transform((c) => (c.kind === undefined ? { ...c, kind: "completed" } : c))
  .pipe(
    z.discriminatedUnion(
      "kind",
      [
        z.object({
          key: z.string(),
          label: z.string(),
          recommended: z.boolean().optional(),
          kind: z.literal("completed"),
          reason: z
            .undefined({
              error: "{field} is only accepted with kind withdrawn",
            })
            .optional(),
        }),
        z.object({
          key: z.string(),
          label: z.string(),
          recommended: z.boolean().optional(),
          kind: z.literal("withdrawn"),
          reason: reason(`{field} must be one of ${REASONS.join(", ")}`),
        }),
      ],
      { error: "{field} must be completed or withdrawn" },
    ),
  )
  .transform((c): RequestChoice =>
    c.kind === "completed"
      ? {
          key: c.key,
          label: c.label,
          kind: "completed",
          reason: null,
          recommended: c.recommended === true,
        }
      : {
          key: c.key,
          label: c.label,
          kind: "withdrawn",
          reason: c.reason,
          recommended: c.recommended === true,
        },
  );

export const requestChoicesSchema = choiceList(
  requestChoiceSchema,
  "omit it for a work request without choices",
);
