import { z } from "zod";
import { REQUEST_TYPES } from "./actions";
import { checkNotation } from "./card-fields";
import { cardsSchemaFor } from "./card-schema";
import { choicesSchema, requestChoicesSchema } from "./choice-schema";
import {
  ACTION_CARD_ADVICE,
  ACTION_CARD_LIMITS,
  CARD_LIMITS,
  KEY_PATTERN,
  LEVELS,
  QUESTION_MAX_LENGTH,
  REASONS,
  TITLE_ADVICE,
  TITLE_MAX_LENGTH,
  charLength,
} from "./limits";
import type {
  CompletionRequest,
  DeferRequest,
  DeferralRegistration,
  RegisterRequest,
  UserRequestRegistration,
} from "./requests";
import { termsField } from "./term-schema";
import {
  NOT_OBJECT,
  checkPlainLine,
  firstOf,
  reason,
  seqNumber,
  shortLine,
  strict,
  text,
  unknownField,
} from "./validation";

const replacesSchema = strict(
  {
    seq: seqNumber("replaces.seq must be a positive integer"),
    reason: reason(`replaces.reason must be one of ${REASONS.join(", ")}`),
    note: text("replaces.note must be a non-empty string").optional(),
  },
  "replaces must be an object",
);

const cardsSchema = cardsSchemaFor(CARD_LIMITS.count);
const actionCardsSchema = cardsSchemaFor(
  ACTION_CARD_LIMITS.max,
  ACTION_CARD_ADVICE,
);

const ORDER_KEYS = "order must be a non-empty array of card keys";

const orderSchemaFor = (max: number, advice?: string) =>
  z
    .array(z.unknown(), { error: ORDER_KEYS })
    .min(1, { error: ORDER_KEYS })
    .refine(
      (keys) => keys.every((k) => typeof k === "string" && KEY_PATTERN.test(k)),
      { error: ORDER_KEYS },
    )
    .superRefine((keys, ctx) => {
      if (new Set(keys).size !== keys.length) {
        ctx.addIssue({
          code: "custom",
          message: "order must not repeat a key",
        });
      } else if (keys.length > max) {
        ctx.addIssue({
          code: "custom",
          message: `order must have at most ${max} keys${advice ? `; ${advice}` : ""}`,
        });
      }
    })
    .pipe(z.array(z.string()));
const orderSchema = orderSchemaFor(CARD_LIMITS.count);
const actionOrderSchema = orderSchemaFor(
  ACTION_CARD_LIMITS.max,
  ACTION_CARD_ADVICE,
);

const MOVED: Record<string, string> = {
  detail: "put it in a text card",
  risk_note: "put it in a text card",
  diffs: "send each diff as a card with part diff",
};

const movedOr = (moved: Record<string, string>) => (key: string) =>
  Object.hasOwn(moved, key)
    ? `${key} is no longer accepted; ${moved[key]}`
    : unknownField(key);

const CHOICES_REQUIRED =
  "choices is required for a new action; write 2 to 4 choices";

const CARDS_REQUIRED =
  "cards must have at least one card; the smallest is one text card";

const titleField = text("title must be a non-empty string")
  .regex(/^[^\r\n]*$/u, {
    error: `title must be a single line; ${TITLE_ADVICE}`,
  })
  .superRefine((title, ctx) => {
    if (charLength(title) > TITLE_MAX_LENGTH) {
      ctx.addIssue({
        code: "custom",
        message: `title must be at most ${TITLE_MAX_LENGTH} characters (got ${charLength(title)}); ${TITLE_ADVICE}`,
      });
      return;
    }
    checkPlainLine(title, ctx);
  });
const questionField = shortLine(
  QUESTION_MAX_LENGTH,
  `question must be a single line of at most ${QUESTION_MAX_LENGTH} characters`,
).optional();
const cardsField = cardsSchema.nullish();
const actionCardsField = actionCardsSchema.nullish();
// orderField を z.unknown() にするのは、replaces が無ければ checkOrder が中身を見ずに断るため。
// 型は、checkOrder を通った後に orderSchema.parse で付ける。
const orderField = z.unknown().optional();

function checkOrder(
  r: { replaces?: unknown; order?: unknown },
  ctx: z.RefinementCtx,
  schema: typeof orderSchema = orderSchema,
) {
  if (r.order === undefined) {
    return;
  }
  if (!r.replaces) {
    ctx.addIssue({
      code: "custom",
      path: ["order"],
      message:
        "order is only accepted with replaces; the order of cards is the order",
    });
    return;
  }
  const order = schema.safeParse(r.order);
  if (!order.success) {
    ctx.addIssue({
      code: "custom",
      path: ["order"],
      message: firstOf(order.error.issues).message,
    });
  }
}

export const registerRequestSchema: z.ZodType<RegisterRequest> = strict(
  {
    title: titleField,
    question: questionField,
    ok_forecast: z.enum(LEVELS, {
      error: `ok_forecast must be one of ${LEVELS.join(", ")}`,
    }),
    need_forecast: z.enum(LEVELS, {
      error: `need_forecast must be one of ${LEVELS.join(", ")}`,
    }),
    on_ok: text("on_ok must be a non-empty string").superRefine(checkNotation),
    on_ng: text("on_ng must be a non-empty string").superRefine(checkNotation),
    resumes: seqNumber(
      "resumes must be a positive integer (the D number without D)",
    ).optional(),
    replaces: replacesSchema.optional(),
    choices: choicesSchema.optional(),
    cards: actionCardsField,
    order: orderField,
    terms: termsField,
  },
  NOT_OBJECT,
  movedOr(MOVED),
)
  .superRefine((r, ctx) => {
    if (!r.replaces && (r.cards ?? []).length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["cards"],
        message: CARDS_REQUIRED,
      });
      return;
    }
    if (!r.replaces && r.choices === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["choices"],
        message: CHOICES_REQUIRED,
      });
      return;
    }
    checkOrder(r, ctx, actionOrderSchema);
  })
  .transform(({ order, ...r }) => ({
    ...r,
    cards: r.cards ?? [],
    ...(order === undefined ? {} : { order: actionOrderSchema.parse(order) }),
  }));

const MOVED_REQUEST: Record<string, string> = {
  steps: "put it in a text card",
  hand_back: "put it in a text card",
};

export const userRequestRegistrationSchema: z.ZodType<UserRequestRegistration> =
  strict(
    {
      title: titleField,
      type: z
        .enum(REQUEST_TYPES, {
          error: `type must be one of ${REQUEST_TYPES.join(", ")}`,
        })
        .optional(),
      question: questionField,
      choices: requestChoicesSchema.nullable().optional(),
      cards: cardsField,
      order: orderField,
      replaces: replacesSchema.optional(),
      terms: termsField,
    },
    NOT_OBJECT,
    movedOr(MOVED_REQUEST),
  )
    .superRefine(checkOrder)
    .transform(({ order, ...r }) => ({
      ...r,
      cards: r.cards ?? [],
      ...(order === undefined ? {} : { order: orderSchema.parse(order) }),
    }));

export const completionRequestSchema: z.ZodType<CompletionRequest> = strict(
  { note: text("note must be a non-empty string").optional() },
  NOT_OBJECT,
);

export const deferralRegistrationSchema: z.ZodType<DeferralRegistration> =
  strict(
    {
      title: text("title must be a non-empty string"),
      revisit_when: text("revisit_when must be a non-empty string"),
    },
    NOT_OBJECT,
  );

export const deferRequestSchema: z.ZodType<DeferRequest> = strict(
  {
    revisit_when: text("revisit_when must be a non-empty string"),
    note: text("note must be a non-empty string").optional(),
  },
  NOT_OBJECT,
);
