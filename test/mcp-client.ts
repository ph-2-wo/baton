import { expect } from "vitest";
import { handleApi } from "../apps/api/src/api";
import { NOW, allow, type Auth, setup } from "./helpers";

export const ME = "cse_01abc";
export const OTHER = "cse_02def";

// apps/api が署名した URL を handleUpload（apps/upload）が検証できるよう、両方に同じ UPLOAD_ENV を渡す。
export const UPLOAD_ENV = {
  IMAGE_UPLOAD_URL: "https://upload.example.test",
  IMAGE_UPLOAD_KEY: "test-upload-key",
};

interface Tool {
  name: string;
  description: string;
  inputSchema: { properties: Record<string, { description?: string }> };
  annotations: { readOnlyHint?: boolean };
}

interface RpcBody {
  result?: {
    isError?: boolean;
    content?: { type: string; text: string }[];
    tools?: Tool[];
  };
  error?: unknown;
}

export function client(
  t = setup(),
  session: string | null = ME,
  upload: Partial<typeof UPLOAD_ENV> = UPLOAD_ENV,
  extraHeaders: Record<string, string> = {},
) {
  const rpc = async (
    method: string,
    params: unknown,
    auth: Auth = allow,
    as: string | null = session,
  ) => {
    const res = await handleApi(
      new Request("https://api.example.test/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...extraHeaders,
          ...(as === null ? {} : { "x-baton-session-id": as }),
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
      t.db,
      auth,
      () => NOW,
      undefined,
      t.images.bucket,
      upload,
      t.changes,
    );
    return {
      status: res.status,
      sessionHeader: res.headers.get("mcp-session-id"),
      body: (await res.json()) as RpcBody,
    };
  };
  const call = async (
    name: string,
    args: unknown = {},
    as: string | null = session,
  ) => {
    const r = await t.watch(`tools/call ${name}`, true, () =>
      rpc("tools/call", { name, arguments: args }, allow, as),
    );
    return {
      isError: r.body.result?.isError === true,
      text: r.body.result?.content?.[0]?.text ?? "",
    };
  };
  // tools() で toHaveLength を見るのは、result.tools が空だと、戻り値の要素を見る assertion が何も確かめずに通るため。
  const tools = async () => {
    const list = (await rpc("tools/list", {})).body.result?.tools ?? [];
    expect(list).toHaveLength(9);
    return list;
  };
  const turn = (id = ME) => t.agent.turn({ workspace: "o/r" }, id);
  return { t, rpc, call, tools, turn };
}

export const card = (key: string, body: string, title?: string) => ({
  key,
  ...(title === undefined ? {} : { title }),
  parts: [{ part: "text", body }],
});
