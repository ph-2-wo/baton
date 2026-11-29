import { z } from "zod";
import {
  approvalRequestSchema,
  choiceRequestSchema,
  commentEditRequestSchema,
  commentRequestSchema,
  commentTemplateRequestSchema,
  doneRequestSchema,
  withdrawalRequestSchema,
} from "./decision-schema";
import {
  completionRequestSchema,
  deferRequestSchema,
  deferralRegistrationSchema,
  registerRequestSchema,
  userRequestRegistrationSchema,
} from "./register-schema";
import { termRequestSchema } from "./term-schema";
import { isSeq, toParsed, turnRequestSchema, type Parsed } from "./validation";

export const parseTermRequest = (input: unknown) =>
  toParsed(termRequestSchema, input);
export const parseTurnRequest = (input: unknown) =>
  toParsed(turnRequestSchema, input);
export const parseRegisterRequest = (input: unknown) =>
  toParsed(registerRequestSchema, input);
export const parseUserRequestRegistration = (input: unknown) =>
  toParsed(userRequestRegistrationSchema, input);
export const parseCompletionRequest = (input: unknown) =>
  toParsed(completionRequestSchema, input);
export const parseDeferralRegistration = (input: unknown) =>
  toParsed(deferralRegistrationSchema, input);
export const parseDeferRequest = (input: unknown) =>
  toParsed(deferRequestSchema, input);
export const parseApprovalRequest = (input: unknown) =>
  toParsed(approvalRequestSchema, input);
export const parseWithdrawalRequest = (input: unknown) =>
  toParsed(withdrawalRequestSchema, input);
export const parseChoiceRequest = (input: unknown) =>
  toParsed(choiceRequestSchema, input);
export const parseCommentRequest = (input: unknown) =>
  toParsed(commentRequestSchema, input);
export const parseCommentEditRequest = (input: unknown) =>
  toParsed(commentEditRequestSchema, input);
export const parseCommentTemplateRequest = (input: unknown) =>
  toParsed(commentTemplateRequestSchema, input);
export const parseDoneRequest = (input: unknown) =>
  toParsed(doneRequestSchema, input);

export function decodeSegment(raw: string): string | undefined {
  try {
    const s = decodeURIComponent(raw);
    return s.length > 0 ? s : undefined;
  } catch {
    return undefined;
  }
}

export function parseSeqParam(raw: string, field = "seq"): Parsed<number> {
  const schema = z
    .string()
    .regex(/^[1-9]\d*$/u, { error: `${field} must be a positive integer` })
    .transform(Number)
    .refine(isSeq, { error: `${field} is too large` });
  return toParsed(schema, raw, field);
}
