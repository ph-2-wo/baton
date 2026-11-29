import { describe, expect, it } from "vitest";
import { S, setup } from "./helpers";

describe("user request type", () => {
  it("defaults to work, keeps report apart in the turn's pending_report_seqs and lists the type with the request", async () => {
    const { turn, registerRequest, requestDetail, agent } = setup();
    await turn();
    expect((await registerRequest("w")).ok).toBe(true);
    expect((await registerRequest("r", { type: "report" })).ok).toBe(true);
    expect((await registerRequest("w2", { type: "work" })).ok).toBe(true);
    expect(
      (
        (await agent.pending()).body.requests as {
          seq: number;
          type: string;
        }[]
      ).map((q) => [q.seq, q.type]),
    ).toEqual([
      [1, "work"],
      [2, "report"],
      [3, "work"],
    ]);
    expect(await requestDetail(2)).toMatchObject({ type: "report" });
    expect((await turn()).body).toMatchObject({
      pending_request_seqs: [1, 2, 3],
      pending_report_seqs: [2],
    });
  });

  it("drops a report from pending_report_seqs once it is done, and rejects an unknown type", async () => {
    const { turn, registerRequest, ui } = setup();
    await turn();
    await registerRequest("r", { type: "report" });
    await ui("PUT", `/sessions/${S}/user-requests/1/done`, {
      done: true,
      choice_key: "understood",
    });
    expect((await turn()).body).toMatchObject({
      pending_request_seqs: [],
      pending_report_seqs: [],
    });
    expect(await registerRequest("x", { type: "memo" })).toMatchObject({
      status: 400,
      body: { field: "type" },
    });
    expect(await registerRequest("x", { type: null })).toMatchObject({
      status: 400,
      body: { field: "type" },
    });
  });

  it("carries the type over when a replacement omits it, and takes the new one when it is sent", async () => {
    const { turn, registerRequest, requestDetail } = setup();
    await turn();
    await registerRequest("r", { type: "report" });
    await registerRequest("r2", { replaces: { seq: 1, reason: "sent_back" } });
    expect(await requestDetail(2)).toMatchObject({
      type: "report",
      replaces_seq: 1,
    });
    await registerRequest("r3", {
      type: "work",
      replaces: { seq: 2, reason: "sent_back" },
    });
    expect(await requestDetail(3)).toMatchObject({ type: "work" });
  });
});

describe("user request type and choices", () => {
  const AB = [
    { key: "a", label: "A" },
    { key: "b", label: "B" },
  ];
  const sentBack = (seq: number) => ({ seq, reason: "sent_back" });

  const counts = (raw: ReturnType<typeof setup>["raw"]) => [
    raw
      .prepare("SELECT COUNT(*) AS n FROM items WHERE item_kind = 'request'")
      .get(),
    raw.prepare("SELECT COUNT(*) AS n FROM item_decisions").get(),
  ];
  const refused = {
    status: 400,
    body: { error: "invalid_value", field: "choices" },
  };

  it("refuses a new report that omits choices, and records nothing", async () => {
    const { turn, agent, raw } = setup();
    await turn();
    expect(
      await agent.registerRequest({
        title: "r",
        type: "report",
      }),
    ).toMatchObject(refused);
    expect(counts(raw)).toEqual([{ n: 0 }, { n: 0 }]);
  });

  it("refuses a new report with choices null, and records nothing", async () => {
    const { turn, agent, raw } = setup();
    await turn();
    expect(
      await agent.registerRequest({
        title: "r",
        type: "report",
        choices: null,
      }),
    ).toMatchObject(refused);
    expect(counts(raw)).toEqual([{ n: 0 }, { n: 0 }]);
  });

  it("refuses a work request re-issued as a report that omits choices, leaving the original pending", async () => {
    const { turn, agent, registerRequest, raw } = setup();
    await turn();
    await registerRequest("w");
    expect(
      await agent.registerRequest({
        title: "r",
        type: "report",
        replaces: sentBack(1),
      }),
    ).toMatchObject(refused);
    expect(counts(raw)).toEqual([{ n: 1 }, { n: 0 }]);
  });

  it("refuses a report re-issued with choices null, leaving the original pending", async () => {
    const { turn, agent, registerRequest, raw } = setup();
    await turn();
    await registerRequest("r", { type: "report", choices: AB });
    expect(
      await agent.registerRequest({
        title: "r2",
        replaces: sentBack(1),
        choices: null,
      }),
    ).toMatchObject(refused);
    expect(counts(raw)).toEqual([{ n: 1 }, { n: 0 }]);
  });

  it("accepts a work request without choices, and with choices null", async () => {
    const { turn, registerRequest, requestDetail } = setup();
    await turn();
    await registerRequest("w");
    await registerRequest("w2", { choices: null });
    expect(await requestDetail(1)).toMatchObject({ type: "work", choices: [] });
    expect(await requestDetail(2)).toMatchObject({ type: "work", choices: [] });
  });

  it("keeps the sent choices on a report, and carries them over a re-issue that omits them", async () => {
    const { turn, registerRequest, requestDetail } = setup();
    await turn();
    await registerRequest("r", { type: "report", choices: AB });
    await registerRequest("r2", { replaces: sentBack(1) });
    expect(await requestDetail(1)).toMatchObject({
      choices: [{ key: "a" }, { key: "b" }],
    });
    expect(await requestDetail(2)).toMatchObject({
      type: "report",
      choices: [{ key: "a" }, { key: "b" }],
    });
  });

  it("lets a report be re-issued as a work request with choices null", async () => {
    const { turn, registerRequest, requestDetail } = setup();
    await turn();
    await registerRequest("r", { type: "report", choices: AB });
    await registerRequest("w", {
      type: "work",
      choices: null,
      replaces: sentBack(1),
    });
    expect(await requestDetail(2)).toMatchObject({ type: "work", choices: [] });
  });
});
