// ツールの名前は、そのツールの結果を受ける hook event の名前を snake_case にしたものにする。
// flagInput は、output.ts の関数 flag が返す zod の schema と同じ値を受ける。
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { REPLY_FIELDS } from "../mcp/fields";
import { object, string } from "../mcp/schema-parts";

// MCP Apps の拡張の _meta.ui.visibility を ["app"] にすると、host はそのツールをエージェントのツールの一覧に入れない。
const HOOK_ONLY = { ui: { visibility: ["app"] } };

const flagInput = (description: string) => ({
  anyOf: [{ type: "boolean" }, { enum: ["true", "false"] }],
  description,
});

const replyFields = (description: string) => ({
  type: "array",
  items: { enum: [...REPLY_FIELDS] },
  description,
});

const lines = (...rows: string[]) => rows.join("\n");

const NOT_FOR_AGENT =
  "Called only by an agent hook (type mcp_tool); not for the agent.";

const RESULT =
  "The result is the hook's JSON output as text; {} when there is nothing to add.";

const SESSION_ID =
  "The session_id field of the hook input. Used as the session when given; without it the x-baton-session-id header, or the client's params._meta, names the session. Needed for an agent that cannot send the header, such as Codex CLI.";

const READ = { readOnlyHint: true, openWorldHint: false } as const;

const SESSION_START: Tool = {
  name: "session_start",
  description: lines(
    NOT_FOR_AGENT,
    "Returns the user's replies in the session as a timeline, so that the agent can read them again after its conversation was compacted. The timeline is what item_list returns with include_decided true and the same fields.",
    "Records nothing: replies on the screen that the agent has not received yet stay so.",
    "The result is the hook's JSON output as text.",
  ),
  inputSchema: object(
    {
      session_id: string(SESSION_ID),
      fields: replyFields(
        "The kinds of reply to return. The hook definition sets it as a literal. Leave out messages for an agent that keeps the user's messages itself when it compacts, such as Codex CLI.",
      ),
    },
    ["fields"],
  ),
  annotations: READ,
  _meta: HOOK_ONLY,
};

const USER_PROMPT_SUBMIT: Tool = {
  name: "user_prompt_submit",
  description: lines(
    NOT_FOR_AGENT,
    "Records one turn of the session (creating the session on its first turn) and returns the context about pending items and what the user did on the screen.",
    "With agent codex, a call from a subagent (params._meta.threadId differs from the session) records nothing and returns {}, so the user's replies stay for the main agent.",
    RESULT,
  ),
  inputSchema: object(
    {
      cwd: string(
        "The cwd field of the hook input. Its last part names the workspace of the session; without a usable value the workspace is unknown.",
      ),
      agent: string(
        "The name of the agent harness that runs the session, for example claude-code or codex. The hook definition sets it as a literal. Kept from the first turn that has it.",
      ),
      place: string(
        "Where the session runs, for example cloud, or local for the user's own computer. The hook definition sets it as a literal. Kept from the first turn that has it.",
      ),
      session_id: string(SESSION_ID),
      prompt: string(
        "The prompt field of the hook input. Stored as written with the turn, pasted secrets included; omit it to store no text. Text too large for one database row is not stored. Input that no person typed is not stored either: agent messages and task notifications with agent claude-code, scheduled heartbeats with agent codex.",
      ),
    },
    [],
  ),
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  _meta: HOOK_ONLY,
};

const STOP: Tool = {
  name: "stop",
  description: lines(
    NOT_FOR_AGENT,
    "Returns what the user did on the screen and the agent has not received yet, and records it as received.",
    "Without such a reply, returns a prompt to continue when no action is pending and no work is requested from the user, so that the agent submits its next step.",
    RESULT,
  ),
  inputSchema: object(
    {
      stop_hook_active: flagInput(
        "The stop_hook_active field of the hook input. Unless it is false, the prompt to continue is not returned.",
      ),
      agent: string(
        "The name of the agent harness that runs the session, for example codex. The hook definition sets it as a literal. With codex the prompt to continue and the screen's reply are returned as a block decision with a reason; with any other value, or without it, as additionalContext.",
      ),
      session_id: string(SESSION_ID),
    },
    ["stop_hook_active"],
  ),
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  _meta: HOOK_ONLY,
};

const MESSAGE_DISPLAY: Tool = {
  name: "message_display",
  description: lines(
    NOT_FOR_AGENT,
    "Appends the pending items and the link to the session's screen to the last chunk of a message.",
    RESULT,
  ),
  inputSchema: object(
    {
      final: flagInput(
        "The final field of the hook input. Only the last chunk gets the list.",
      ),
      delta: string("The delta field of the hook input."),
    },
    ["final"],
  ),
  annotations: READ,
  _meta: HOOK_ONLY,
};

export const HOOK_TOOLS: Tool[] = [
  SESSION_START,
  USER_PROMPT_SUBMIT,
  STOP,
  MESSAGE_DISPLAY,
];
