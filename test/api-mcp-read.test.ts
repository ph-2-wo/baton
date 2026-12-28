import { describe, expect, it } from "vitest";
import { action } from "./helpers";
import { ME, OTHER, card, client } from "./mcp-client";

const PENDING = { include_decided: false, fields: [] };

describe("item_list with sessions, and item_get", () => {
  it("reads another session when sessions is given, with a heading per session", async () => {
    const { call, turn } = client();
    await turn();
    await turn(OTHER);
    await call("action_create", action("Other act"), OTHER);
    const r = await call("item_list", { ...PENDING, sessions: [OTHER, ME] });
    expect(r.text).toBe(
      [
        `# Session ${OTHER}`,
        "2026-10-07T01:23Z N1 registered (action, pending, turn 1)",
        "  Other act",
        "",
        `# Session ${ME}`,
        "There is nothing to show.",
        "",
      ].join("\n"),
    );
  });

  it("reads another session by its id as given and refuses an empty id", async () => {
    const { call, turn } = client();
    await turn();
    await turn(OTHER);
    await call("action_create", action("Other act"), OTHER);
    const ok = await call("item_list", { ...PENDING, sessions: [OTHER] });
    expect(ok.text).toContain("Other act");
    const bad = await call("item_list", { ...PENDING, sessions: [""] });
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
      'item_list (include_decided: true, fields: ["revisit_when"]) shows deferrals',
    );
    const n = await call("item_get", { item: "N9" });
    expect(n.text).toContain("item_not_found");
    expect(n.text).toContain(
      "item_list (include_decided: true, fields: []) shows the numbers",
    );
    expect((await call("item_get", { item: "A3" })).text).toContain(
      "numbered with N (N3)",
    );
  });
});
