import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { ToolContext } from "./args";
import { actionCreate, deferralCreate, requestCreate } from "./create";
import { exampleList, itemGet, itemList, termList } from "./read";
import { toolError } from "./results";
import { itemSettle } from "./settle";
import { termWrite } from "./term-write";
import { imageUploadCreate } from "./upload";

type Handler = (ctx: ToolContext, input: unknown) => Promise<CallToolResult>;

const HANDLERS: Record<string, Handler> = {
  item_list: itemList,
  item_get: itemGet,
  action_create: actionCreate,
  request_create: requestCreate,
  deferral_create: deferralCreate,
  item_settle: itemSettle,
  term_list: termList,
  term_write: termWrite,
  example_list: exampleList,
  image_upload_create: imageUploadCreate,
};

export async function callTool(
  ctx: ToolContext,
  name: string,
  input: unknown,
): Promise<CallToolResult> {
  const handler = Object.hasOwn(HANDLERS, name) ? HANDLERS[name] : undefined;
  if (handler === undefined) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: `Unknown tool: ${name}. The tools are ${Object.keys(HANDLERS).join(", ")}.`,
        },
      ],
    };
  }
  try {
    return await handler(ctx, input);
  } catch (e) {
    return toolError(e);
  }
}
