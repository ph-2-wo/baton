import { z } from "zod";
import {
  COMMENT_MAX_LENGTH,
  COMMENT_TEMPLATE_MAX_LENGTH,
  REASONS,
  charLength,
} from "./limits";
import type {
  ApprovalRequest,
  ChoiceRequest,
  CommentEditRequest,
  CommentRequest,
  CommentTemplateRequest,
  DoneRequest,
  WithdrawalRequest,
} from "./requests";
import {
  NOT_OBJECT,
  isText,
  keyString,
  reason,
  seqNumber,
  strict,
  text,
} from "./validation";

export const approvalRequestSchema: z.ZodType<ApprovalRequest> = strict(
  {
    partial: z.boolean({ error: "partial must be a boolean" }).optional(),
    note: z.unknown().optional(),
  },
  NOT_OBJECT,
)
  .superRefine((r, ctx) => {
    if (r.partial === true) {
      if (!isText(r.note)) {
        ctx.addIssue({
          code: "custom",
          path: ["note"],
          message: "note is required when partial is true",
        });
      }
    } else if (r.note !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["note"],
        message: "note is only accepted with partial: true",
      });
    }
  })
  .transform((r): ApprovalRequest => {
    if (r.partial === true && isText(r.note)) {
      return { partial: true, note: r.note };
    }
    return r.partial === false ? { partial: false } : {};
  });

export const withdrawalRequestSchema: z.ZodType<WithdrawalRequest> = strict(
  {
    reason: reason(`reason must be one of ${REASONS.join(", ")}`),
    note: text("note must be a non-empty string").optional(),
  },
  NOT_OBJECT,
);

export const choiceRequestSchema: z.ZodType<ChoiceRequest> = strict(
  { key: keyString("key must be a choice key or null").nullable() },
  NOT_OBJECT,
);

const COMMENT_TEXT = `text must be a non-empty string of at most ${COMMENT_MAX_LENGTH} characters`;
const commentText = z
  .string({ error: COMMENT_TEXT })
  .refine((t) => t.trim().length > 0 && charLength(t) <= COMMENT_MAX_LENGTH, {
    error: COMMENT_TEXT,
  });

export const commentRequestSchema: z.ZodType<CommentRequest> = strict(
  {
    card_id: seqNumber("card_id must be a positive integer").optional(),
    text: commentText,
  },
  NOT_OBJECT,
);

export const commentEditRequestSchema: z.ZodType<CommentEditRequest> = strict(
  { text: commentText },
  NOT_OBJECT,
);

const TEMPLATE_BODY = `body must be a non-empty string of at most ${COMMENT_TEMPLATE_MAX_LENGTH} characters`;
const templateBody = z
  .string({ error: TEMPLATE_BODY })
  .refine(
    (t) => t.trim().length > 0 && charLength(t) <= COMMENT_TEMPLATE_MAX_LENGTH,
    { error: TEMPLATE_BODY },
  );

export const commentTemplateRequestSchema: z.ZodType<CommentTemplateRequest> =
  strict({ body: templateBody }, NOT_OBJECT);

export const doneRequestSchema: z.ZodType<DoneRequest> = strict(
  {
    done: z.boolean({ error: "done must be a boolean" }),
    choice_key: keyString("choice_key must be a choice key").optional(),
  },
  NOT_OBJECT,
).superRefine((r, ctx) => {
  if (!r.done && r.choice_key !== undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["choice_key"],
      message: "choice_key is only accepted with done: true",
    });
  }
});
