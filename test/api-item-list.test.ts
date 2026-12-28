import { describe, expect, it } from "vitest";
import { S, action } from "./helpers";
import { REPLIES, joined, timelineSession } from "./timeline-fixtures";

const deferral = (title: string) => ({ title, revisit_when: "after X" });

describe("item_list: the timeline", () => {
  it("returns the registrations and the user's replies as written, oldest first", async () => {
    const s = timelineSession();
    await s.say("12:00", "first\n\nsecond *line*");
    await s.act("12:01", "action_create", action("Split the tool"));
    await s.act("12:02", "request_create", { title: "Set the token" });
    await s.comment("12:03", 1, "Why now?\nReally?", 1);
    await s.press("12:04", 1, "ok");
    await s.say("12:05", "Drop it");
    await s.act("12:06", "item_settle", {
      item: "N1",
      outcome: "withdrawn",
      reason: "unneeded",
      note: "said in chat",
    });
    await s.writeAt("12:07", () =>
      s.t.ui("PUT", `/sessions/${S}/user-requests/2/done`, { done: true }),
    );
    await s.writeAt("12:08", () =>
      s.t.ui("POST", `/sessions/${S}/user-requests/2/comments`, {
        text: "Set",
      }),
    );
    expect(await s.list(true, REPLIES)).toBe(
      joined(
        "2026-10-07T12:00Z message (turn 1)",
        "  first",
        "",
        "  second *line*",
        "2026-10-07T12:01Z N1 registered (action, settled, turn 1)",
        "  Split the tool",
        "2026-10-07T12:02Z N2 registered (request (work), settled, turn 1)",
        "  Set the token",
        "2026-10-07T12:03Z N1 comment (card why)",
        "  Why now?",
        "  Really?",
        "2026-10-07T12:04Z N1 pressed on the screen (turn 1)",
        "  ok (approved)",
        "2026-10-07T12:05Z message (turn 2)",
        "  Drop it",
        "2026-10-07T12:06Z N1 recorded by the agent (turn 2)",
        "  withdrawn, unneeded",
        "  note: said in chat",
        "2026-10-07T12:07Z N2 pressed on the screen (turn 2)",
        "  completed",
        "2026-10-07T12:08Z N2 comment (whole)",
        "  Set",
      ),
    );
  });

  it("says so when there is nothing to show", async () => {
    const s = timelineSession();
    await s.say("12:00", "hello");
    expect(await s.list(true, ["decisions", "comments"])).toBe(
      "There is nothing to show.\n",
    );
  });
});

describe("item_list: fields", () => {
  const seeded = async () => {
    const s = timelineSession();
    await s.say("12:00", "hello");
    await s.act("12:01", "action_create", {
      ...action("Act"),
      question: "Which one?",
    });
    await s.act("12:02", "deferral_create", deferral("Later"));
    await s.comment("12:03", 1, "c");
    await s.press("12:04", 1, "ok");
    return s;
  };
  const act = [
    "2026-10-07T12:01Z N1 registered (action, settled, turn 1)",
    "  Act",
  ];
  const later = [
    "2026-10-07T12:02Z D1 registered (deferral, pending, turn 1)",
    "  Later",
  ];

  it.each([
    ["question", ["  - question: Which one?"], []],
    [
      "choices",
      [
        "  - choices: ok / 直してほしい (withdrawn, sent_back) / やらない (withdrawn, rejected)",
      ],
      [],
    ],
    ["cards", ["  - card why* (text): 理由"], []],
    ["ok_forecast", ["  - ok_forecast: high"], []],
    ["need_forecast", ["  - need_forecast: mid"], []],
    ["on_ok", ["  - on_ok: 進める"], []],
    ["on_ng", ["  - on_ng: 止まる"], []],
    ["revisit_when", [], ["  - revisit_when: after X"]],
  ])(
    "adds only %s to the registrations when it is the only field",
    async (field, ofAction, ofDeferral) => {
      const s = await seeded();
      expect(await s.list(true, [field])).toBe(
        joined(...act, ...ofAction, ...later, ...ofDeferral),
      );
    },
  );

  it.each([
    [
      "decisions",
      [],
      [
        "2026-10-07T12:04Z N1 pressed on the screen (turn 1)",
        "  ok (approved)",
      ],
    ],
    ["comments", [], ["2026-10-07T12:03Z N1 comment (whole)", "  c"]],
    ["messages", ["2026-10-07T12:00Z message (turn 1)", "  hello"], []],
  ])(
    "adds only the %s when it is the only field",
    async (field, before, after) => {
      const s = await seeded();
      expect(await s.list(true, [field])).toBe(
        joined(...before, ...act, ...later, ...after),
      );
    },
  );

  it("returns the registrations alone when fields is empty", async () => {
    const s = await seeded();
    expect(await s.list(true, [])).toBe(joined(...act, ...later));
  });

  it.each([
    ["neither argument", {}],
    ["no fields", { include_decided: true }],
    ["no include_decided", { fields: ["comments"] }],
    ["an unknown name", { include_decided: true, fields: ["title"] }],
  ])(
    "names both required arguments and every field in one error for %s",
    async (_, input) => {
      const s = await seeded();
      const r = await s.call("item_list", input);
      expect(r.isError).toBe(true);
      expect(r.text).toContain(
        "include_decided and fields are both required. include_decided is true (also items already settled) or false (pending items only). fields is an array of the names to return, from question, choices, cards, ok_forecast, need_forecast, on_ok, on_ng, revisit_when, decisions, comments, messages",
      );
    },
  );
});

describe("item_list: include_decided", () => {
  it("leaves out only the settled items and deferrals when false, and returns every message either way", async () => {
    const s = timelineSession();
    await s.say("12:00", "hello");
    await s.act("12:01", "action_create", action("Done"));
    await s.press("12:02", 1, "ok");
    await s.act("12:03", "action_create", action("Open"));
    await s.act("12:04", "deferral_create", deferral("Dropped"));
    await s.act("12:05", "item_settle", {
      item: "D1",
      outcome: "withdrawn",
      reason: "unneeded",
    });
    await s.act("12:06", "deferral_create", deferral("Later"));
    await s.say("12:07", "bye");
    const hello = ["2026-10-07T12:00Z message (turn 1)", "  hello"];
    const open = [
      "2026-10-07T12:03Z N2 registered (action, pending, turn 1)",
      "  Open",
    ];
    const rest = [
      "2026-10-07T12:06Z D2 registered (deferral, pending, turn 1)",
      "  Later",
      "2026-10-07T12:07Z message (turn 2)",
      "  bye",
    ];
    expect(await s.list(false, REPLIES)).toBe(
      joined(...hello, ...open, ...rest),
    );
    expect(await s.list(true, REPLIES)).toBe(
      joined(
        ...hello,
        "2026-10-07T12:01Z N1 registered (action, settled, turn 1)",
        "  Done",
        "2026-10-07T12:02Z N1 pressed on the screen (turn 1)",
        "  ok (approved)",
        ...open,
        "2026-10-07T12:04Z D1 registered (deferral, settled, turn 1)",
        "  Dropped",
        "2026-10-07T12:05Z D1 recorded by the agent (turn 1)",
        "  withdrawn, unneeded",
        ...rest,
      ),
    );
  });
});

describe("item_list: linked items", () => {
  it("links a deferral to the action it came from and to the action it was resumed as", async () => {
    const s = timelineSession();
    await s.say("12:00");
    await s.act("12:01", "action_create", action("Act"));
    await s.act("12:02", "item_settle", {
      item: "N1",
      outcome: "deferred",
      revisit_when: "after X",
    });
    await s.act("12:03", "action_create", {
      ...action("Act again"),
      resumes: 1,
    });
    expect(await s.list(true, ["decisions"])).toBe(
      joined(
        "2026-10-07T12:01Z N1 registered (action, settled, turn 1)",
        "  Act",
        "2026-10-07T12:02Z N1 recorded by the agent (turn 1)",
        "  deferred",
        "2026-10-07T12:02Z D1 registered (deferral, settled, turn 1, moved from N1)",
        "  Act",
        "2026-10-07T12:03Z N2 registered (action, pending, turn 1)",
        "  Act again",
        "2026-10-07T12:03Z D1 recorded by the agent (turn 1)",
        "  resumed as N2",
      ),
    );
  });

  it("links a re-submission both ways and shows a comment on a carried-over card once, on the number it was written on", async () => {
    const s = timelineSession();
    await s.say("12:00");
    await s.act("12:01", "action_create", action("Act"));
    await s.comment("12:02", 1, "unclear", 1);
    await s.press("12:03", 1, "fix");
    await s.act("12:04", "action_create", {
      ...action("Act v2"),
      cards: [],
      replaces: { seq: 1, reason: "sent_back" },
    });
    expect(await s.list(true, ["decisions", "comments"])).toBe(
      joined(
        "2026-10-07T12:01Z N1 registered (action, settled, turn 1, re-submitted as N2)",
        "  Act",
        "2026-10-07T12:02Z N1 comment (card why)",
        "  unclear",
        "2026-10-07T12:03Z N1 pressed on the screen (turn 1)",
        "  直してほしい (withdrawn, sent_back)",
        "2026-10-07T12:04Z N2 registered (action, pending, turn 1, re-submission of N1)",
        "  Act v2",
      ),
    );
  });
});

describe("item_list: replies taken back or changed", () => {
  it("leaves out deleted comments, and shows an edited one at the time it was written", async () => {
    const s = timelineSession();
    await s.say("12:00");
    await s.act("12:01", "action_create", action("Act"));
    await s.comment("12:02", 1, "typo");
    await s.comment("12:03", 1, "deleted");
    await s.writeAt("12:04", () =>
      s.t.ui("PATCH", `/sessions/${S}/comments/1`, { text: "fixed" }),
    );
    await s.writeAt("12:05", () =>
      s.t.ui("DELETE", `/sessions/${S}/comments/2`),
    );
    expect(await s.list(true, ["comments"])).toBe(
      joined(
        "2026-10-07T12:01Z N1 registered (action, pending, turn 1)",
        "  Act",
        "2026-10-07T12:02Z N1 comment (whole, edited 2026-10-07T12:04Z)",
        "  fixed",
      ),
    );
  });

  it("leaves out an undone choice, and the item is pending again", async () => {
    const s = timelineSession();
    await s.say("12:00");
    await s.act("12:01", "action_create", action("Act"));
    await s.press("12:02", 1, "ok");
    await s.press("12:03", 1, null);
    expect(await s.list(true, ["decisions"])).toBe(
      joined(
        "2026-10-07T12:01Z N1 registered (action, pending, turn 1)",
        "  Act",
      ),
    );
  });

  it("shows only the last choice when the user pressed another one", async () => {
    const s = timelineSession();
    await s.say("12:00");
    await s.act("12:01", "action_create", action("Act"));
    await s.press("12:02", 1, "ok");
    await s.press("12:03", 1, "no");
    expect(await s.list(true, ["decisions"])).toBe(
      joined(
        "2026-10-07T12:01Z N1 registered (action, settled, turn 1)",
        "  Act",
        "2026-10-07T12:03Z N1 pressed on the screen (turn 1)",
        "  やらない (withdrawn, rejected)",
      ),
    );
  });
});

describe("item_list: turns without a message", () => {
  const NOTICE =
    "<task-notification>\n<status>completed</status>\n</task-notification>";
  const seeded = async () => {
    const s = timelineSession();
    await s.say("12:00");
    await s.say("12:01");
    await s.say("12:02", "hello");
    await s.say("12:03");
    await s.say("12:04", NOTICE);
    await s.say("12:05", NOTICE);
    return s;
  };

  it("says in the first line which turns have no text and how many no person started", async () => {
    const s = await seeded();
    expect(await s.list(true, ["messages"])).toBe(
      joined(
        "No message text is stored for these turns: 1-2, 4. Turns started by an automatic notice, not by the user: 2.",
        "2026-10-07T12:02Z message (turn 3)",
        "  hello",
      ),
    );
  });

  it("does not say it when messages is not in fields", async () => {
    const s = await seeded();
    expect(await s.list(true, ["comments"])).toBe(
      "There is nothing to show.\n",
    );
  });
});
