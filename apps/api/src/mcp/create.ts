import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import {
  parseDeferralRegistration,
  parseRegisterRequest,
  parseUserRequestRegistration,
} from "../../../../shared/model/parse";
import { createAction } from "../actions";
import { createDeferral } from "../deferrals";
import { createUserRequest } from "../user-requests";
import { mySession, unwrap, type ToolContext } from "./args";
import { registeredText, textResult } from "./results";

export async function actionCreate(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const req = unwrap(parseRegisterRequest(input ?? {}));
  const response = await createAction(ctx.env, mySession(ctx), req, ctx.now());
  return textResult(
    registeredText({
      response,
      resumes: req.resumes,
      replacesSeq: req.replaces?.seq,
    }),
  );
}

export async function requestCreate(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const req = unwrap(parseUserRequestRegistration(input ?? {}));
  const response = await createUserRequest(
    ctx.env,
    mySession(ctx),
    req,
    ctx.now(),
  );
  return textResult(
    registeredText({ response, replacesSeq: req.replaces?.seq }),
  );
}

export async function deferralCreate(
  ctx: ToolContext,
  input: unknown,
): Promise<CallToolResult> {
  const req = unwrap(parseDeferralRegistration(input ?? {}));
  const { seq } = await createDeferral(
    ctx.env.DB,
    mySession(ctx),
    req,
    ctx.now(),
  );
  return textResult(`D${seq}\n`);
}
