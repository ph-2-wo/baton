import { describe, expect, it } from "vitest";
import { action, NOW } from "./helpers";
import { ME, OTHER, card, client } from "./mcp-client";

describe("item_list and item_get", () => {
  it("lists pending requests, actions and deferrals with card bodies", async () => {
    const { call, turn } = client();
    await turn();
    await call("action_create", {
      ...action("Act"),
      cards: [card("why", "Because")],
    });
    await call("request_create", {
      title: "Req",
      cards: [card("how", "Steps")],
    });
    await call("deferral_create", { title: "Later", revisit_when: "after X" });
    const r = await call("item_list");
    expect(r.text).toBe(
      [
        "Requests to the user: work (not done)",
        "- **N2** Req",
        "  - kind: request (work)",
        "  - card how* (text): Steps",
        "",
        "Actions (pending)",
        "- **N1** Act",
        "  - kind: action",
        "  - forecast: ok high, need mid",
        "  - choices: ok / 直してほしい (withdrawn, sent_back) / やらない (withdrawn, rejected)",
        "  - card why* (text): Because",
        "  - on ok: 進める",
        "  - on ng: 止まる",
        "",
        "Deferrals (not decided)",
        "- **D1** Later",
        "  - revisit when: after X",
        "",
      ].join("\n"),
    );
  });

  it("says so when nothing is pending", async () => {
    const { call, turn } = client();
    await turn();
    expect((await call("item_list")).text).toBe(
      "There are no pending actions, requests or deferrals.\n",
    );
  });

  it("lists settled items with their decisions only when include_decided is set", async () => {
    const { call, turn } = client();
    await turn();
    await call("action_create", action("Act"));
    await call("item_settle", { item: "N1", outcome: "approved" });
    expect((await call("item_list")).text).toContain("There are no pending");
    const r = await call("item_list", { include_decided: true });
    expect(r.text).toContain(`- **N1** Act (registered ${NOW}, turn 1)`);
    expect(r.text).toContain(`decision: agent approved (${NOW} turn 1)`);
    expect(r.text).not.toContain("card why");
  });

  it("reads another session when sessions is given, with a heading per session", async () => {
    const { call, turn } = client();
    await turn();
    await turn(OTHER);
    await call("action_create", action("Other act"), OTHER);
    const r = await call("item_list", { sessions: [OTHER, ME] });
    expect(r.text).toContain(
      `# Session ${OTHER}\nActions (pending)\n- **N1** Other act`,
    );
    expect(r.text).toContain(`# Session ${ME}\nThere are no pending`);
  });

  it("reads another session by its id as given and refuses an empty id", async () => {
    const { call, turn } = client();
    await turn();
    await turn(OTHER);
    await call("action_create", action("Other act"), OTHER);
    const ok = await call("item_list", { sessions: [OTHER] });
    expect(ok.text).toContain("Other act");
    const bad = await call("item_list", { sessions: [""] });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain("must not be empty");
  });

  it("reads one item in full: the screen's decision and the next step for a sent-back request", async () => {
    const { t, call, turn } = client();
    await turn();
    await call("request_create", {
      title: "Req",
      cards: [card("how", "Steps")],
      choices: [
        { key: "done", label: "done" },
        { key: "no", label: "unclear", kind: "withdrawn", reason: "sent_back" },
      ],
    });
    await t.ui("PUT", `/sessions/${ME}/user-requests/1/done`, {
      done: true,
      choice_key: "no",
    });
    const r = await call("item_get", { item: "n1" });
    expect(r.text).toContain(
      'decision: screen "unclear" withdrawn, sent_back (turn 1)',
    );
    expect(r.text).toContain(
      'request_create and replaces: {"seq": 1, "reason": "sent_back"}',
    );
  });

  it("refuses a deferral number, an unknown number and an old-style number in item_get", async () => {
    const { call, turn } = client();
    await turn();
    expect((await call("item_get", { item: "D1" })).text).toContain(
      "item_list shows deferrals",
    );
    const n = await call("item_get", { item: "N9" });
    expect(n.text).toContain("item_not_found");
    expect(n.text).toContain("item_list shows the numbers");
    expect((await call("item_get", { item: "A3" })).text).toContain(
      "numbered with N (N3)",
    );
  });
});
