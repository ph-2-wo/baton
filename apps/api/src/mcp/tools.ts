// ツール名の接頭辞（mcp__baton__ など）は Claude Code が付けるので、name には付けない。
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import {
  ACTION_CREATE_DESCRIPTION,
  DEFERRAL_CREATE_DESCRIPTION,
  EXAMPLE_LIST_DESCRIPTION,
  IMAGE_UPLOAD_CREATE_DESCRIPTION,
  ITEM_GET_DESCRIPTION,
  ITEM_LIST_DESCRIPTION,
  ITEM_SETTLE_DESCRIPTION,
  REQUEST_CREATE_DESCRIPTION,
  TERM_LIST_DESCRIPTION,
  TERM_WRITE_DESCRIPTION,
} from "./descriptions";
import {
  ACTION_CREATE_INPUT,
  DEFERRAL_CREATE_INPUT,
  EXAMPLE_LIST_INPUT,
  IMAGE_UPLOAD_CREATE_INPUT,
  ITEM_GET_INPUT,
  ITEM_LIST_INPUT,
  ITEM_SETTLE_INPUT,
  REQUEST_CREATE_INPUT,
  TERM_LIST_INPUT,
  TERM_WRITE_INPUT,
} from "./schema";
import type { InputSchema } from "./schema-parts";

const READ = {
  readOnlyHint: true,
  openWorldHint: false,
} as const;
// 書くツールは何も消さない（term_write の delete も行を残す）ので、destructiveHint は false。
// 同じ呼び出しを繰り返すと、もう1件できるので、idempotentHint は false。
const WRITE = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

function tool(
  name: string,
  description: string,
  inputSchema: InputSchema,
  annotations: Tool["annotations"],
): Tool {
  return { name, description, inputSchema, annotations };
}

export const TOOLS: Tool[] = [
  tool("item_list", ITEM_LIST_DESCRIPTION, ITEM_LIST_INPUT, READ),
  tool("item_get", ITEM_GET_DESCRIPTION, ITEM_GET_INPUT, READ),
  tool("action_create", ACTION_CREATE_DESCRIPTION, ACTION_CREATE_INPUT, WRITE),
  tool(
    "request_create",
    REQUEST_CREATE_DESCRIPTION,
    REQUEST_CREATE_INPUT,
    WRITE,
  ),
  tool(
    "deferral_create",
    DEFERRAL_CREATE_DESCRIPTION,
    DEFERRAL_CREATE_INPUT,
    WRITE,
  ),
  tool("item_settle", ITEM_SETTLE_DESCRIPTION, ITEM_SETTLE_INPUT, WRITE),
  tool("term_list", TERM_LIST_DESCRIPTION, TERM_LIST_INPUT, READ),
  tool("term_write", TERM_WRITE_DESCRIPTION, TERM_WRITE_INPUT, WRITE),
  tool("example_list", EXAMPLE_LIST_DESCRIPTION, EXAMPLE_LIST_INPUT, READ),
  // image_upload_create は、データベースにも画像の保存先にも書かない。
  // ただし呼ぶたびに新しい署名付き URL を発行するので、READ でなく WRITE にする。
  tool(
    "image_upload_create",
    IMAGE_UPLOAD_CREATE_DESCRIPTION,
    IMAGE_UPLOAD_CREATE_INPUT,
    WRITE,
  ),
];
