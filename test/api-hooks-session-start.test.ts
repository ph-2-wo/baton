import { describe, expect, it } from "vitest";
import { S, action } from "./helpers";
import { hookClient } from "./hook-client";
import { REPLIES, timelineSession } from "./timeline-fixtures";

describe("session_start", () => {
  const seeded = async () => {
    const s = timelineSession();
    await s.say("12:00", "hello");
    await s.act("12:01", "action_create", action("Act"));
    await s.comment("12:02", 1, "c");
    await s.press("12:03", 1, "ok");
    return s;
  };

  it("returns the number of replies, how to read the rest, and the same timeline as item_list", async () => {
    const s = await seeded();
    const r = await s.hook.call("session_start", { fields: REPLIES });
    expect(r.json).toEqual({
      hookSpecificOutput: {
        hookEventName: "SessionStart",
        additionalContext: [
          "The user's replies in this session, oldest first: 3 items.",
          "A later reply can change an earlier one. This is a record of the past, and some of it has already been carried out.",
          'If this text is cut off, the rest is in item_list (include_decided: true, fields: ["decisions", "comments", "messages"]).',
          "",
          await s.list(true, REPLIES),
        ].join("\n"),
      },
    });
  });

  it("returns only the kinds of reply in fields, and names them in the call to read the rest", async () => {
    const s = await seeded();
    const fields = ["decisions", "comments"];
    const r = await s.hook.call("session_start", { fields });
    const context = s.hook.contextOf(r.json) ?? "";
    expect(context).toContain("oldest first: 2 items.");
    expect(context).toContain(
      'item_list (include_decided: true, fields: ["decisions", "comments"])',
    );
    expect(context.endsWith(await s.list(true, fields))).toBe(true);
    expect(context).not.toContain("hello");
  });

  it("adds nothing when the session has nothing to show", async () => {
    const s = timelineSession();
    await s.say("12:00", "hello");
    const r = await s.hook.call("session_start", { fields: ["decisions"] });
    expect(r.json).toEqual({});
  });

  it("leaves the replies on the screen to be handed at the next stop", async () => {
    const s = await seeded();
    await s.hook.call("session_start", { fields: REPLIES });
    const r = await s.hook.call("stop", { stop_hook_active: "true" });
    expect(s.hook.contextOf(r.json)).toContain('- N1 Act: "ok" (approved)');
  });

  it("reads the session in session_id when the client sends no header", async () => {
    const s = await seeded();
    const h = hookClient(s.t, { session: null });
    const r = await h.call("session_start", {
      session_id: S,
      fields: ["messages"],
    });
    expect(h.contextOf(r.json)).toContain("  hello");
  });

  it.each([
    ["no fields", {}],
    ["a name that is not a reply", { fields: ["cards"] }],
  ])("names the kinds of reply in the error for %s", async (_, input) => {
    const s = await seeded();
    const r = await s.hook.call("session_start", input);
    expect(r.isError).toBe(true);
    expect(r.text).toContain("from decisions, comments, messages");
  });
});
