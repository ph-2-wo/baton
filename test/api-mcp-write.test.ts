import { describe, expect, it } from "vitest";
import { TERM_LOOKUP_LIMITS } from "../shared/model/limits";
import { action, NOW } from "./helpers";
import { ME, client } from "./mcp-client";

describe("item_settle", () => {
  it("records approved and partially_approved for an action", async () => {
    const { t, call, turn } = client();
    await turn();
    await call("action_create", action("a"));
    await call("action_create", action("b"));
    expect(
      (await call("item_settle", { item: "N1", outcome: "approved" })).text,
    ).toBe("N1 is recorded as approved (turn 1).\n");
    const partial = await call("item_settle", {
      item: "N2",
      outcome: "partially_approved",
      note: "write yes, push no",
    });
    expect(partial.text).toBe(
      "N2 is recorded as partially approved (turn 1).\n",
    );
    expect((await t.agent.action(2, ME)).body).toMatchObject({
      decisions: [{ kind: "partially_approved", note: "write yes, push no" }],
    });
  });

  it("requires a note for partially_approved and refuses fields the outcome does not take", async () => {
    const { call, turn } = client();
    await turn();
    await call("action_create", action("a"));
    expect(
      (await call("item_settle", { item: "N1", outcome: "partially_approved" }))
        .text,
    ).toContain("note is required with outcome partially_approved");
    expect(
      (
        await call("item_settle", {
          item: "N1",
          outcome: "approved",
          note: "x",
        })
      ).text,
    ).toContain("note is not accepted with outcome approved");
    expect(
      (
        await call("item_settle", {
          item: "N1",
          outcome: "completed",
          reason: "unneeded",
        })
      ).text,
    ).toContain("reason is not accepted with outcome completed");
  });

  it("records a withdrawal of an action, a request and a deferral", async () => {
    const { call, turn } = client();
    await turn();
    await call("action_create", action("a"));
    await call("request_create", { title: "r" });
    await call("deferral_create", { title: "d", revisit_when: "w" });
    const texts = [
      (
        await call("item_settle", {
          item: "N1",
          outcome: "withdrawn",
          reason: "rejected",
        })
      ).text,
      (
        await call("item_settle", {
          item: "N2",
          outcome: "withdrawn",
          reason: "unneeded",
          note: "n",
        })
      ).text,
      (
        await call("item_settle", {
          item: "D1",
          outcome: "withdrawn",
          reason: "unneeded",
        })
      ).text,
    ];
    expect(texts).toEqual([
      "N1 is recorded as withdrawn (rejected, turn 1).\n",
      "N2 is recorded as withdrawn (unneeded, turn 1).\n",
      "D1 is recorded as withdrawn (unneeded, turn 1).\n",
    ]);
  });

  it("requires a reason for withdrawn", async () => {
    const { call, turn } = client();
    await turn();
    await call("action_create", action("a"));
    const r = await call("item_settle", { item: "N1", outcome: "withdrawn" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain(
      "reason must be one of rejected, sent_back, unneeded",
    );
  });

  it("records the completion of a request", async () => {
    const { call, turn } = client();
    await turn();
    await call("request_create", { title: "r" });
    expect(
      (
        await call("item_settle", {
          item: "N1",
          outcome: "completed",
          note: "token set",
        })
      ).text,
    ).toBe("N1 is recorded as completed (turn 1).\n");
  });

  it("moves an action to a deferral and returns the D number", async () => {
    const { call, turn } = client();
    await turn();
    await call("action_create", action("a"));
    const r = await call("item_settle", {
      item: "N1",
      outcome: "deferred",
      revisit_when: "after X",
    });
    expect(r.text).toBe("N1 is moved to a deferral: D1 (turn 1).\n");
    expect((await call("item_list")).text).toContain(
      "moved from N1 (read it with item_get N1)",
    );
  });

  it("names the outcomes that fit when the kind does not", async () => {
    const { call, turn } = client();
    await turn();
    await call("action_create", action("a"));
    await call("request_create", { title: "r" });
    await call("deferral_create", { title: "d", revisit_when: "w" });
    expect(
      (await call("item_settle", { item: "N1", outcome: "completed" })).text,
    ).toContain("N1 is an action; outcome completed is for a request");
    expect(
      (await call("item_settle", { item: "N2", outcome: "approved" })).text,
    ).toContain("N2 is a request; outcome approved is for an action");
    expect(
      (await call("item_settle", { item: "D1", outcome: "approved" })).text,
    ).toContain("to bring it back, call action_create with resumes: 1");
  });

  it("refuses an item that was already re-submitted and says how to look", async () => {
    const { call, turn } = client();
    await turn();
    await call("action_create", action("a"));
    await call(
      "action_create",
      action("a2", { replaces: { seq: 1, reason: "unneeded" } }),
    );
    const r = await call("item_settle", { item: "N1", outcome: "approved" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("already_decided");
    expect(r.text).toContain("item_get shows its state");
  });

  it("asks to realign when a withdrawal with sent_back makes it 2 times in a row", async () => {
    const { t, call, turn } = client();
    await turn();
    await call("action_create", action("v1"));
    await t.ui("PUT", `/sessions/${ME}/actions/1/choice`, { key: "fix" });
    await call(
      "action_create",
      action("v2", { replaces: { seq: 1, reason: "sent_back" } }),
    );
    const r = await call("item_settle", {
      item: "N2",
      outcome: "withdrawn",
      reason: "sent_back",
    });
    expect(r.text).toContain(
      "N2 is recorded as withdrawn (sent_back, turn 1).",
    );
    expect(r.text).toContain("sent back 2 times in a row");
    expect(r.text).toContain(
      "Before re-submitting, list the user's requests on this matter from the first one to the latest",
    );
  });
});

describe("term_list and term_write", () => {
  const list = (terms: string[]) => ({ terms });

  it("adds, looks up, edits, deletes and restores an explanation", async () => {
    const { call, turn } = client();
    await turn();
    expect((await call("term_list", list(["tone"]))).text).toBe(
      "## tone\nNo explanation matches this word.\n",
    );
    expect(
      (
        await call("term_write", {
          method: "add",
          term: "tone",
          body: "colour",
        })
      ).text,
    ).toBe('Added an explanation to "tone" (id 1).\n');
    expect((await call("term_list", list(["tone"]))).text).toBe(
      "## tone\n- **tone**\n  - id 1 (o/r): colour\n",
    );
    expect(
      (
        await call("term_write", {
          method: "edit",
          id: 1,
          body: "meaning colour",
        })
      ).text,
    ).toBe('Edited the explanation of "tone" (id 1).\n');
    expect((await call("term_write", { method: "delete", id: 1 })).text).toBe(
      'Deleted the explanation of "tone" (id 1).\n',
    );
    expect((await call("term_list", list(["tone"]))).text).toBe(
      "## tone\nNo explanation matches this word.\n",
    );
    expect((await call("term_write", { method: "restore", id: 1 })).text).toBe(
      'Restored the explanation of "tone" (id 1).\n',
    );
    expect((await call("term_list", list(["tone"]))).text).toBe(
      "## tone\n- **tone**\n  - id 1 (o/r): meaning colour\n",
    );
  });

  it("returns only the explanations of the words asked for, never the whole glossary", async () => {
    const { call, turn } = client();
    await turn();
    for (const term of ["tone", "tone mark", "one", "icon"]) {
      await call("term_write", { method: "add", term, body: `about ${term}` });
    }
    expect((await call("term_list", list(["Tone", "zzz"]))).text).toBe(
      [
        "## Tone",
        "- **one**",
        "  - id 3 (o/r): about one",
        "- **tone**",
        "  - id 1 (o/r): about tone",
        "- **tone mark**",
        "  - id 2 (o/r): about tone mark",
        "## zzz",
        "No explanation matches this word.",
        "",
      ].join("\n"),
    );
  });

  it("says how many explanations were left out and to look up a longer word, one over the limit", async () => {
    const { call, turn } = client();
    await turn();
    const over = TERM_LOOKUP_LIMITS.relatedPerWord + 1;
    for (let i = 0; i < over; i += 1) {
      await call("term_write", {
        method: "add",
        term: `key${String(i).padStart(2, "0")}`,
        body: "b",
      });
    }
    const text = (await call("term_list", list(["key"]))).text;
    expect({
      shown: text.split("\n").filter((l) => l.startsWith("  - id ")).length,
      note: text.split("\n").find((l) => l.startsWith("(")),
    }).toEqual({
      shown: TERM_LOOKUP_LIMITS.relatedPerWord,
      note: "(Not shown: 1 more (explanations), matched because they contain this word or are contained in it. Look up a longer word to narrow them.)",
    });
  });

  it("shows no note at the limit", async () => {
    const { call, turn } = client();
    await turn();
    for (let i = 0; i < TERM_LOOKUP_LIMITS.relatedPerWord; i += 1) {
      await call("term_write", { method: "add", term: `key${i}`, body: "b" });
    }
    expect((await call("term_list", list(["key"]))).text).not.toContain(
      "Not shown",
    );
  });

  it("keeps explanations the user deleted on the screen apart, only for the words asked for", async () => {
    const { t, call, turn } = client();
    await turn();
    await call("term_write", { method: "add", term: "tone", body: "colour" });
    await call("term_write", { method: "add", term: "icon", body: "picture" });
    await t.ui("DELETE", `/sessions/${ME}/term-bodies/1`);
    await t.ui("DELETE", `/sessions/${ME}/term-bodies/2`);
    expect((await call("term_list", list(["tone"]))).text).toBe(
      [
        "## tone",
        "Explanations the user deleted on the screen:",
        `- **tone** id 1 (o/r, deleted at ${NOW}): colour`,
        "",
      ].join("\n"),
    );
  });

  it("does not return an explanation the agent deleted", async () => {
    const { call, turn } = client();
    await turn();
    await call("term_write", { method: "add", term: "tone", body: "colour" });
    await call("term_write", { method: "delete", id: 1 });
    expect((await call("term_list", list(["tone"]))).text).not.toContain(
      "colour",
    );
  });

  it("refuses a missing or unused field per method, and an unknown id", async () => {
    const { call, turn } = client();
    await turn();
    expect(
      (await call("term_write", { method: "add", term: "x" })).text,
    ).toContain("body");
    expect(
      (await call("term_write", { method: "delete", id: 1, body: "x" })).text,
    ).toContain("body is not accepted with method delete");
    expect(
      (await call("term_write", { method: "edit", body: "x" })).text,
    ).toContain("id must be a positive integer");
    const none = await call("term_write", { method: "delete", id: 9 });
    expect(none.text).toContain("term_not_found");
    expect(none.text).toContain("term_list shows the ids");
  });
});
