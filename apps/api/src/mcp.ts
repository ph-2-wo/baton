import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import type { ApiApp, ApiBindings } from "./bindings";
import { callHookTool } from "./hooks/call";
import { HOOK_TOOLS } from "./hooks/tools";
import {
  LEGACY_SESSION_HEADER,
  SESSION_HEADER,
  sessionFromMeta,
  type ToolContext,
} from "./mcp/args";
import { callTool } from "./mcp/call";
import { TOOLS } from "./mcp/tools";
import { HOOK_MCP, MCP } from "./paths";

interface McpEndpoint {
  path: string;
  name: string;
  tools: Tool[];
  call: (
    ctx: ToolContext,
    name: string,
    input: unknown,
  ) => Promise<CallToolResult>;
}

const ENDPOINTS: McpEndpoint[] = [
  { path: MCP, name: "baton", tools: TOOLS, call: callTool },
  {
    path: HOOK_MCP,
    name: "baton-hooks",
    tools: HOOK_TOOLS,
    call: callHookTool,
  },
];

function createMcpServer(e: McpEndpoint, ctx: ToolContext): McpServer {
  const mcp = new McpServer(
    { name: e.name, version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  // ツールの定義は JSON Schema で手書きし、入力の検証は shared/model/ のスキーマで行う。
  // SDK の zod による検証を通さないので、registerTool を使わない。
  // 代わりに、McpServer の下にある Server（mcp.server）の setRequestHandler を使う。
  mcp.server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: e.tools,
  }));
  const reads = new Set(
    e.tools
      .filter((t) => t.annotations?.readOnlyHint === true)
      .map((t) => t.name),
  );
  mcp.server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const result = await e.call(
      { ...ctx, sessionId: ctx.sessionId ?? sessionFromMeta(req.params._meta) },
      req.params.name,
      req.params.arguments,
    );
    // 結果を返す前に changed を待つのは、実行環境によっては、待たない Promise が応答の後に切られることがあるため。
    if (result.isError !== true && !reads.has(req.params.name)) {
      await ctx.env.CHANGES.changed();
    }
    return result;
  });
  return mcp;
}

const sessionOf = (headers: Headers): string | undefined => {
  const v = (
    headers.get(SESSION_HEADER) ?? headers.get(LEGACY_SESSION_HEADER)
  )?.trim();
  return v === undefined || v === "" ? undefined : v;
};

// registerMcp が登録するルートには、createApi（api.ts）が先に登録した auth の middleware が通したリクエストだけが届く。
// stateless mode の transport は使い回せないので、リクエストごとに McpServer と transport を作る。
export function registerMcp(app: ApiApp, now: () => string) {
  for (const e of ENDPOINTS) {
    app.all(e.path, async (c) => {
      const env: ApiBindings = c.env;
      const server = createMcpServer(e, {
        env,
        sessionId: sessionOf(c.req.raw.headers),
        now,
      });
      // sessionIdGenerator を渡さないと、stateless mode になる。
      const transport = new WebStandardStreamableHTTPServerTransport({
        enableJsonResponse: true,
      });
      await server.connect(transport);
      return transport.handleRequest(c.req.raw);
    });
  }
}
