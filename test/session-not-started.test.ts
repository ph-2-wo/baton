import { describe, expect, it } from "vitest";
import { action, setup } from "./helpers";

describe("session_not_found", () => {
  it("is returned for listing, registering and deciding before any turn", async () => {
    const { agent } = setup();
    const expected = {
      ok: false,
      status: 404,
      body: expect.objectContaining({ error: "session_not_found" }),
    };
    expect(await agent.pending()).toEqual(expected);
    expect(await agent.action(1)).toEqual(expected);
    expect(await agent.register(action("a"))).toEqual(expected);
    expect(await agent.approve(1, {})).toEqual(expected);
    expect(await agent.withdraw(1, { reason: "unneeded" })).toEqual(expected);
    expect(await agent.registerRequest({ title: "t" })).toEqual(expected);
    expect(await agent.complete(1, {})).toEqual(expected);
    expect(await agent.withdrawRequest(1, { reason: "unneeded" })).toEqual(
      expected,
    );
    expect(await agent.defer(1, { revisit_when: "w" })).toEqual(expected);
    expect(
      await agent.registerDeferral({ title: "t", revisit_when: "w" }),
    ).toEqual(expected);
    expect(await agent.withdrawDeferral(1, { reason: "unneeded" })).toEqual(
      expected,
    );
  });
});
