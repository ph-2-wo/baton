import { describe, expect, it } from "vitest";
import { racingCalls } from "./api-fixtures";
import { NOW, S, action, itemId } from "./helpers";

const REPLACEMENT = `INSERT INTO items (session_id, item_kind, seq, title, question, ok_forecast, need_forecast, on_ok, on_ng, replaces_id, created_at, created_turn) VALUES ('${S}', 'action', 2, 'other', NULL, 'high', 'high', 'x', 'y', ${itemId("action", 1)}, '${NOW}', 1)`;

async function oneAction() {
  const r = racingCalls();
  await r.agent.turn({ workspace: "o/r" });
  await r.agent.register(action("a"));
  return r;
}

const decisionCount = (raw: ReturnType<typeof racingCalls>["raw"]) =>
  raw
    .prepare(
      `SELECT COUNT(*) AS n FROM item_decisions WHERE item_id = ${itemId("action", 1)}`,
    )
    .get();

describe("decisions raced after the check", () => {
  it("refuses an approval when the action was re-issued after the check", async () => {
    const { raw, agent, cutInOnce } = await oneAction();
    cutInOnce(REPLACEMENT);
    expect(await agent.approve(1, { partial: false })).toMatchObject({
      status: 409,
      body: { error: "already_decided" },
    });
    expect(decisionCount(raw)).toEqual({ n: 0 });
  });

  it("refuses a request completion when the request was re-issued after the check", async () => {
    const { raw, agent, cutInOnce } = racingCalls();
    await agent.turn({ workspace: "o/r" });
    await agent.registerRequest({ title: "t" });
    cutInOnce(
      `INSERT INTO items (session_id, item_kind, seq, title, type, replaces_id, created_at, created_turn) VALUES ('${S}', 'request', 2, 'other', 'work', ${itemId("request", 1)}, '${NOW}', 1)`,
    );
    expect(await agent.complete(1, {})).toMatchObject({
      status: 409,
      body: { error: "already_decided" },
    });
    expect(
      raw
        .prepare(
          "SELECT COUNT(*) AS n FROM item_decisions WHERE item_kind = 'request'",
        )
        .get(),
    ).toEqual({ n: 0 });
  });

  it("refuses a deferral when the action was re-issued after the check", async () => {
    const { raw, agent, cutInOnce } = await oneAction();
    cutInOnce(REPLACEMENT);
    expect(await agent.defer(1, { revisit_when: "w" })).toMatchObject({
      status: 409,
      body: { error: "already_decided" },
    });
    expect(decisionCount(raw)).toEqual({ n: 0 });
    expect(raw.prepare("SELECT COUNT(*) AS n FROM deferrals").get()).toEqual({
      n: 0,
    });
  });

  it("refuses a deferral when an open deferral from the action was made after the check", async () => {
    const { raw, agent, cutInOnce } = await oneAction();
    cutInOnce(
      `INSERT INTO deferrals (session_id, seq, title, revisit_when, from_item_id, created_at, created_turn) VALUES ('${S}', 1, 'a', 'w', ${itemId("action", 1)}, '${NOW}', 1)`,
    );
    expect(await agent.defer(1, { revisit_when: "w" })).toMatchObject({
      status: 409,
      body: { error: "already_decided" },
    });
    expect(decisionCount(raw)).toEqual({ n: 0 });
    expect(raw.prepare("SELECT COUNT(*) AS n FROM deferrals").get()).toEqual({
      n: 1,
    });
  });
});
