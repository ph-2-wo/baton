import { handleApi } from "../apps/api/src/api";
import { NOW, S, allow, setup } from "./helpers";

interface RpcBody {
  result?: {
    isError?: boolean;
    content?: { type: string; text: string }[];
    tools?: { name: string; _meta?: unknown }[];
  };
}

interface HookOptions {
  // null なら、x-next-action-session-id ヘッダーを付けない。
  session?: string | null;
  uiUrl?: string | undefined;
}

export function hookClient(t = setup(), o: HookOptions = {}) {
  const session = o.session === undefined ? S : o.session;
  const rpc = async (path: string, method: string, params: unknown) => {
    const res = await handleApi(
      new Request(`https://api.example.test${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...(session === null ? {} : { "x-next-action-session-id": session }),
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
      t.db,
      allow,
      () => NOW,
      o.uiUrl,
      t.images.bucket,
      {},
      t.changes,
    );
    return (await res.json()) as RpcBody;
  };
  const call = async (name: string, args: unknown) => {
    const r = await t.watch(`hook ${name}`, true, () =>
      rpc("/hooks/mcp", "tools/call", { name, arguments: args }),
    );
    const text = r.result?.content?.[0]?.text ?? "";
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { isError: r.result?.isError === true, text, json };
  };
  const toolsOf = async (path: string) =>
    (await rpc(path, "tools/list", {})).result?.tools ?? [];
  const contextOf = (json: unknown) => {
    const out = (json as { hookSpecificOutput?: Record<string, string> })
      .hookSpecificOutput;
    return out?.additionalContext ?? out?.displayContent;
  };
  const prompt = (cwd = "/home/user/example-repo", extra = {}) =>
    call("user_prompt_submit", { cwd, ...extra });
  const workspace = () =>
    (
      t.raw.prepare("SELECT workspace FROM sessions WHERE id = ?").get(S) as
        { workspace: string } | undefined
    )?.workspace;
  const origin = () =>
    t.raw.prepare("SELECT agent, place FROM sessions WHERE id = ?").get(S) as
      { agent: string | null; place: string | null } | undefined;
  return { t, rpc, call, toolsOf, contextOf, prompt, workspace, origin };
}
