import { describe, expect, it } from "vitest";
import { setup } from "./helpers";
import { ME, OTHER, client } from "./mcp-client";

// 旧名のヘッダーの受け付けを消すときに、このファイルごと消す。
describe("POST /mcp: the legacy session header", () => {
  it("accepts the session in the legacy header name", async () => {
    const { call, turn } = client(setup(), null, undefined, {
      "x-next-action-session-id": ME,
    });
    await turn();
    expect((await call("item_list", {})).isError).toBe(false);
  });

  it("reads the new header name before the legacy one", async () => {
    const { call, turn } = client(setup(), ME, undefined, {
      "x-next-action-session-id": OTHER,
    });
    await turn();
    expect((await call("item_list", {})).isError).toBe(false);
  });
});
