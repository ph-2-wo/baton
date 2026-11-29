import { describe, expect, it } from "vitest";
import { racingCalls } from "./api-fixtures";
import { NOW, S, action, setup } from "./helpers";

describe("deferrals", () => {
  it("defers an action: decides it as deferred and creates a deferral copying the title", async () => {
    const { turn, register, agent, detail } = setup();
    await turn();
    await register("a");
    expect(
      await agent.defer(1, {
        revisit_when: "w",
        note: "n",
      }),
    ).toEqual({
      ok: true,
      body: { seq: 1, decided_turn: 1 },
    });
    expect((await agent.pending()).body).toMatchObject({
      actions: [],
      deferrals: [
        {
          seq: 1,
          title: "a",
          revisit_when: "w",
          from_action_seq: 1,
          created_at: NOW,
          created_turn: 1,
        },
      ],
    });
    expect((await detail(1)).decisions).toMatchObject([
      { actor: "agent", kind: "deferred", note: "n" },
    ]);
  });

  it("defers an action again once its deferral is withdrawn", async () => {
    const { turn, register, agent, detail } = setup();
    await turn();
    await register("a");
    await agent.defer(1, {
      revisit_when: "w",
    });
    await agent.withdrawDeferral(1, {
      reason: "unneeded",
    });
    expect(
      await agent.defer(1, {
        revisit_when: "w2",
      }),
    ).toEqual({
      ok: true,
      body: { seq: 2, decided_turn: 1 },
    });
    expect((await detail(1)).decisions).toHaveLength(2);
  });

  it("refuses to defer an action twice and creates no second deferral", async () => {
    const { turn, register, agent, detail, raw } = setup();
    await turn();
    await register("a");
    await agent.defer(1, {
      revisit_when: "w",
    });
    expect(
      await agent.defer(1, {
        revisit_when: "w",
      }),
    ).toMatchObject({
      status: 409,
      body: { error: "already_decided" },
    });
    expect(
      raw
        .prepare(
          "SELECT f.seq, i.seq AS from_action_seq FROM deferrals f JOIN items i ON i.id = f.from_item_id",
        )
        .all(),
    ).toEqual([{ seq: 1, from_action_seq: 1 }]);
    expect((await detail(1)).decisions).toHaveLength(1);
  });

  it("registers a deferral directly and withdraws it once", async () => {
    const { turn, agent } = setup();
    await turn();
    expect(
      await agent.registerDeferral({
        title: "t",
        revisit_when: "w",
      }),
    ).toEqual({ ok: true, body: { seq: 1 } });
    expect((await turn()).body).toMatchObject({ pending_deferral_seqs: [1] });
    expect(
      await agent.withdrawDeferral(1, {
        reason: "unneeded",
      }),
    ).toEqual({ ok: true, body: { decided_turn: 2 } });
    expect(
      await agent.withdrawDeferral(1, {
        reason: "unneeded",
      }),
    ).toMatchObject({ status: 409 });
    expect(
      await agent.withdrawDeferral(9, {
        reason: "unneeded",
      }),
    ).toMatchObject({ status: 404 });
  });

  it("resumes a deferral: registers the action and decides the deferral as resumed, once", async () => {
    const { turn, register, agent, raw } = setup();
    await turn();
    await agent.registerDeferral({
      title: "t",
      revisit_when: "w",
    });
    expect((await register("a", { resumes: 1 })).body).toMatchObject({
      seq: 1,
    });
    expect(
      raw
        .prepare(
          "SELECT d.kind, i.seq AS resumed_action_seq FROM deferral_decisions d JOIN items i ON i.id = d.resumed_item_id",
        )
        .all(),
    ).toEqual([{ kind: "resumed", resumed_action_seq: 1 }]);
    expect(await register("b", { resumes: 1 })).toMatchObject({
      status: 409,
      body: { error: "resumes_not_pending" },
    });
    expect(
      raw
        .prepare("SELECT COUNT(*) AS n FROM items WHERE item_kind = 'action'")
        .get(),
    ).toEqual({
      n: 1,
    });
  });

  it("says replaces_not_pending first when neither the original nor the deferral can be used", async () => {
    const { turn, register, agent } = setup();
    await turn();
    await register("a");
    await agent.approve(1, {});
    await agent.registerDeferral({
      title: "t",
      revisit_when: "w",
    });
    await agent.withdrawDeferral(1, {
      reason: "unneeded",
    });
    expect(
      await register("b", {
        replaces: { seq: 1, reason: "sent_back" },
        resumes: 1,
      }),
    ).toMatchObject({ status: 409, body: { error: "replaces_not_pending" } });
  });

  it("rolls back the resuming action when the deferral gets decided in between", async () => {
    const { raw, agent, cutInOnce } = racingCalls();
    await agent.turn({ workspace: "o/r" });
    await agent.registerDeferral({ title: "t", revisit_when: "w" });
    cutInOnce(
      `INSERT INTO deferral_decisions (session_id, seq, kind, reason, decided_at, decided_turn) VALUES ('${S}', 1, 'withdrawn', 'unneeded', '${NOW}', 1)`,
    );
    expect(await agent.register(action("a", { resumes: 1 }))).toMatchObject({
      status: 409,
      body: { error: "resumes_not_pending" },
    });
    expect(
      raw
        .prepare("SELECT COUNT(*) AS n FROM items WHERE item_kind = 'action'")
        .get(),
    ).toEqual({
      n: 0,
    });
  });
});
