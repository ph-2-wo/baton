import { describe, expect, it } from "vitest";
import { handleApi } from "../apps/api/src/api";
import {
  ACTION_CREATE_EXAMPLE,
  PART_PAIRS,
  REQUEST_CREATE_EXAMPLE,
} from "../apps/api/src/mcp/examples";
import { CARD_PARTS } from "../shared/model/limits";
import { action, allow, refuse, setup } from "./helpers";
import { ME, card, client } from "./mcp-client";

describe("POST /mcp: the tool list", () => {
  it("lists the 10 tools and no longer lists access_probe", async () => {
    const { rpc } = client();
    const r = await rpc("tools/list", {});
    expect(r.status).toBe(200);
    expect(r.body.result?.tools?.map((t) => t.name)).toEqual([
      "item_list",
      "item_get",
      "action_create",
      "request_create",
      "deferral_create",
      "item_settle",
      "term_list",
      "term_write",
      "example_list",
      "image_upload_create",
    ]);
  });

  it("marks only the reading tools as read-only", async () => {
    const { tools } = client();
    expect(
      (await tools())
        .filter((t) => t.annotations.readOnlyHint)
        .map((t) => t.name),
    ).toEqual(["item_list", "item_get", "term_list", "example_list"]);
  });

  it("keeps every description within the 16,384 characters a tool may have", async () => {
    const { tools } = client();
    expect(
      (await tools())
        .filter((t) => t.description.length > 16_384)
        .map((t) => t.name),
    ).toEqual([]);
  });

  it("keeps everything before the example within the 4,096 characters Claude Code passes to the model from the start", async () => {
    const { tools } = client();
    const late = (await tools())
      .filter((t) => ["action_create", "request_create"].includes(t.name))
      .filter((t) => t.description.indexOf("Example.") + 1 > 4096)
      .map((t) => t.name);
    expect(late).toEqual([]);
    expect(
      (await tools())
        .filter((t) => ["action_create", "request_create"].includes(t.name))
        .filter(
          (t) =>
            t.description.indexOf("Example.") <
            t.description.indexOf("Result:"),
        )
        .map((t) => t.name),
    ).toEqual([]);
  });

  it("describes every top-level input property of every tool", async () => {
    const { tools } = client();
    const missing = (await tools()).flatMap((t) =>
      Object.entries(t.inputSchema.properties)
        .filter(([, p]) => !p.description)
        .map(([k]) => `${t.name}.${k}`),
    );
    expect(missing).toEqual([]);
  });

  it("tells the agent to write the values shown on a card in the user's language", async () => {
    const { tools } = client();
    const list = await tools();
    const NOTE =
      "Write it in the language the user writes in. Keep technical terms and names as they are, usually in English, even inside a sentence in another language (e.g. resource, request, storage); do not translate them into everyday words.";
    const required: [string, string][] = [
      ["action_create", "title"],
      ["action_create", "question"],
      ["action_create", "on_ok"],
      ["action_create", "on_ng"],
      ["request_create", "title"],
      ["request_create", "question"],
      ["deferral_create", "title"],
      ["deferral_create", "revisit_when"],
      ["item_settle", "note"],
      ["term_write", "body"],
    ];
    const lacking = required.filter(
      ([name, prop]) =>
        !list
          .find((t) => t.name === name)
          ?.inputSchema.properties[prop]?.description?.includes(NOTE),
    );
    expect(lacking).toEqual([]);
    const created = JSON.stringify(
      list.find((t) => t.name === "action_create"),
    );
    expect(created.split(NOTE).length - 1).toBeGreaterThanOrEqual(10);
    const keeping = list
      .filter((t) => ["action_create", "request_create"].includes(t.name))
      .filter((t) =>
        t.description.includes("do not translate them into everyday words"),
      )
      .map((t) => t.name);
    expect(keeping).toEqual(["action_create", "request_create"]);
  });
});

describe("POST /mcp: calling", () => {
  it("is stateless: no session id is returned and a tool works without initialize", async () => {
    const { rpc, turn } = client();
    await turn();
    const r = await rpc("tools/call", {
      name: "term_list",
      arguments: { terms: ["tone"] },
    });
    expect(r.status).toBe(200);
    expect(r.sessionHeader).toBeNull();
  });

  it("returns only the refusal and does not reach the MCP server when authentication refuses", async () => {
    const deny = refuse(() =>
      Response.json({ error: "denied" }, { status: 401 }),
    );
    const { rpc } = client();
    const r = await rpc("tools/list", {}, deny);
    expect({ status: r.status, body: r.body }).toEqual({
      status: 401,
      body: { error: "denied" },
    });
  });

  it("answers 404 route_not_found for a path that is not an MCP endpoint", async () => {
    const res = await handleApi(
      new Request("https://api.example.test/sessions/cse_01abc/turns", {
        method: "POST",
        body: "{}",
      }),
      setup().db,
      allow,
    );
    expect({ status: res.status, body: await res.json() }).toEqual({
      status: 404,
      body: { error: "route_not_found", message: "route not found" },
    });
  });

  it("refuses an unknown tool name, including the removed access_probe", async () => {
    const { call, turn } = client();
    await turn();
    const r = await call("access_probe", { caller: "tool" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("Unknown tool: access_probe");
  });

  it("tells how to send the session when the header is missing", async () => {
    const { call } = client(setup(), null);
    const r = await call("item_list", { include_decided: false, fields: [] });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("x-baton-session-id");
    expect(r.text).not.toContain("CLAUDE_CODE_REMOTE_SESSION_ID");
    expect(r.text).not.toContain(".mcp.json");
  });

  it("answers session_not_found with how to fix it when the session has no turn yet", async () => {
    const { call } = client();
    const r = await call("item_list", { include_decided: false, fields: [] });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("session_not_found");
    expect(r.text).toContain("first turn has not been recorded");
  });
});

describe("action_create", () => {
  it("registers an action and returns its number and the card order", async () => {
    const { t, call, turn } = client();
    await turn();
    const r = await call("action_create", {
      ...action("Add tags"),
      cards: [card("why", "Because"), card("risk", "Risk")],
    });
    expect(r).toEqual({ isError: false, text: "N1\nCards: why* risk*\n" });
    expect((await t.agent.action(1, ME)).body).toMatchObject({
      title: "Add tags",
      ok_forecast: "high",
      need_forecast: "mid",
    });
  });

  it("marks the changed cards with * when re-submitting, and keeps the rest", async () => {
    const { call, turn } = client();
    await turn();
    await call("action_create", {
      ...action("a"),
      cards: [card("why", "Because"), card("risk", "Risk")],
    });
    const r = await call("action_create", {
      title: "a2",
      ok_forecast: "high",
      need_forecast: "mid",
      on_ok: "go",
      on_ng: "stop",
      replaces: { seq: 1, reason: "unneeded" },
      cards: [card("risk", "Risk, revised")],
    });
    expect(r.text).toBe("N2\nCards: why risk*\n");
  });

  it("records the deferral as resumed when resumes is given", async () => {
    const { call, turn } = client();
    await turn();
    await call("deferral_create", { title: "later", revisit_when: "after X" });
    const r = await call("action_create", { ...action("a"), resumes: 1 });
    expect(r.text).toContain("D1 is recorded as resumed.");
  });

  it("tells that the user deleted an explanation of a word used in the registration", async () => {
    const { t, call, turn } = client();
    await turn();
    await call("term_write", { method: "add", term: "tone", body: "colour" });
    await t.ui("DELETE", `/sessions/${ME}/term-bodies/1`);
    const r = await call("action_create", {
      ...action("a"),
      terms: [{ term: "tone", body: "again" }],
    });
    expect(r.text).toContain(
      'Note: the word "tone" has an explanation the user deleted',
    );
  });

  it("accepts every card part and every field the tool description names", async () => {
    const { call, turn } = client();
    await turn();
    const r = await call("action_create", {
      ...action("All parts"),
      question: "Which one?",
      cards: [
        {
          key: "all",
          title: "Everything",
          parts: [
            {
              part: "text",
              body: "Body with :tone[a point]{key} and :icon{name=clock}",
            },
            { part: "diff", file: "src/a.ts", diff: " keep\n-old\n+new" },
            { part: "mermaid", body: "flowchart TD\n  A --> B" },
            {
              part: "image",
              images: [
                { source_url: "https://example.com/a.png", caption: "A" },
              ],
            },
            {
              part: "quantity",
              view: "bars",
              unit: "n",
              items: [{ label: "A", value: 3, tone: "problem" }],
              marks: [{ label: "goal", value: 2 }],
            },
            { part: "map", mode: "place", q: "Tokyo Station" },
            {
              part: "map",
              mode: "directions",
              origin: "A",
              destination: "B",
              travelmode: "walking",
            },
          ],
        },
      ],
      terms: [{ term: "tone", body: "colour" }],
    });
    expect(r.isError).toBe(false);
    expect(r.text).toContain("N1\nCards: all*\nWarning: card all is about");
  });

  it("passes card text in any language through unchanged", async () => {
    const { call, turn } = client();
    await turn();
    await call("action_create", {
      ...action("a"),
      cards: [card("why", "日本語の本文", "理由")],
    });
    const r = await call("item_get", { item: "N1" });
    expect(r.text).toContain("理由  \n  日本語の本文");
  });

  it("refuses an invalid value with the field and a fix, and records nothing", async () => {
    const { t, call, turn } = client();
    await turn();
    const r = await call("action_create", {
      ...action("a"),
      ok_forecast: "huge",
    });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("invalid_value (field: ok_forecast)");
    expect(r.text).toContain("Nothing was recorded.");
    expect((await t.agent.pending({}, ME)).body).toMatchObject({ actions: [] });
  });

  it("refuses a sixth pending action and says how to make room", async () => {
    const { call, turn } = client();
    await turn();
    for (let i = 1; i <= 5; i++) {
      expect((await call("action_create", action(`a${i}`))).isError).toBe(
        false,
      );
    }
    const r = await call("action_create", action("a6"));
    expect(r.isError).toBe(true);
    expect(r.text).toContain("too_many_pending");
    expect(r.text).toContain("item_settle");
  });

  it("warns when many actions are pending, and still registers", async () => {
    const { call, turn } = client();
    await turn();
    let last = { isError: true, text: "" };
    for (let i = 1; i <= 5; i++) {
      last = await call("action_create", action(`a${i}`));
    }
    expect(last.isError).toBe(false);
    expect(last.text).toContain("Warning: 5 actions are pending");
    expect(last.text).toContain("at most 5");
  });

  it("asks to realign after the same matter is sent back twice in a row", async () => {
    const { t, call, turn } = client();
    await turn();
    await call("action_create", action("v1"));
    await t.ui("PUT", `/sessions/${ME}/actions/1/choice`, { key: "fix" });
    await call(
      "action_create",
      action("v2", { replaces: { seq: 1, reason: "sent_back" } }),
    );
    await t.ui("PUT", `/sessions/${ME}/actions/2/choice`, { key: "fix" });
    const r = await call(
      "action_create",
      action("v3", { replaces: { seq: 2, reason: "sent_back" } }),
    );
    expect(r.text).toContain("sent back 2 times in a row");
    expect(r.text).toContain(
      "First, list the user's requests on this matter from the first one to the latest",
    );
    expect(r.text).toContain("re-submit N3 with replaces");
  });
});

describe("request_create and deferral_create", () => {
  it("registers a work request and a report", async () => {
    const { t, call, turn } = client();
    await turn();
    const work = await call("request_create", {
      title: "Set the token",
      cards: [card("how", "Open the page")],
    });
    const report = await call("request_create", {
      title: "Findings",
      type: "report",
      cards: [card("r", "Result")],
      choices: [
        { key: "ok", label: "understood" },
        { key: "no", label: "unclear", kind: "withdrawn", reason: "sent_back" },
      ],
    });
    expect([work.text, report.text]).toEqual([
      "N1\nCards: how*\n",
      "N2\nCards: r*\n",
    ]);
    expect((await t.agent.request(2, ME)).body).toMatchObject({
      type: "report",
    });
  });

  it("refuses a report without choices", async () => {
    const { call, turn } = client();
    await turn();
    const r = await call("request_create", {
      title: "Findings",
      type: "report",
      cards: [card("r", "Result")],
    });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("choices");
  });

  it("registers a deferral and returns its D number", async () => {
    const { call, turn } = client();
    await turn();
    expect(
      await call("deferral_create", { title: "t", revisit_when: "w" }),
    ).toEqual({
      isError: false,
      text: "D1\n",
    });
    expect((await call("deferral_create", { title: "t" })).text).toContain(
      "revisit_when must be a non-empty string",
    );
  });
});

describe("the session from params._meta", () => {
  const CODEX = "019f-codex-session";

  it("registers an action in the session named by the Codex CLI turn metadata when there is no header", async () => {
    const { rpc, t } = client(setup(), null);
    await t.agent.turn({ workspace: "o/r" }, CODEX);
    const r = await rpc(
      "tools/call",
      {
        name: "action_create",
        arguments: action("a"),
        _meta: { "x-codex-turn-metadata": { session_id: CODEX } },
      },
      allow,
      null,
    );
    expect(r.body.result?.isError).toBeFalsy();
    expect(t.raw.prepare("SELECT session_id FROM items").all()).toEqual([
      { session_id: CODEX },
    ]);
  });

  it("names the other ways to send the session when nothing names it", async () => {
    const { call } = client(setup(), null);
    const r = await call("item_list", { include_decided: false, fields: [] });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("params._meta");
  });
});

describe("POST /mcp: examples in the tool list", () => {
  it("puts the input example in the description of action_create and request_create", async () => {
    const { tools } = client();
    const list = await tools();
    const description = (name: string) =>
      list.find((t) => t.name === name)?.description ?? "";
    expect(description("action_create")).toContain(
      JSON.stringify(ACTION_CREATE_EXAMPLE),
    );
    expect(description("request_create")).toContain(
      JSON.stringify(REQUEST_CREATE_EXAMPLE),
    );
  });

  it("puts the part guide and the part rules in the description of action_create and request_create", async () => {
    const { tools } = client();
    const list = await tools();
    for (const name of ["action_create", "request_create"]) {
      const description = list.find((t) => t.name === name)?.description ?? "";
      for (const pair of PART_PAIRS) {
        expect(description).toContain(JSON.stringify(pair.part));
      }
      expect(description).toContain("How to write each part:");
      expect(description).toContain("classDef");
      expect(description).toContain(":tone[text]{name}");
    }
  });

  it("keeps the notation in on_ok and on_ng, which the part rules do not cover", async () => {
    const { tools } = client();
    const created = (await tools()).find((t) => t.name === "action_create");
    for (const prop of ["on_ok", "on_ng"]) {
      expect(created?.inputSchema.properties[prop]?.description).toContain(
        ":tone[text]{name}",
      );
    }
  });

  it("has a pair of the part shown for every card part", () => {
    expect(new Set(PART_PAIRS.map((pair) => pair.part.part))).toEqual(
      new Set(CARD_PARTS),
    );
  });

  it("does not keep the part rules in the input schema, which Codex drops above 5,000 bytes", async () => {
    const { tools } = client();
    const list = await tools();
    for (const name of ["action_create", "request_create"]) {
      const schema = JSON.stringify(
        list.find((t) => t.name === name)?.inputSchema,
      );
      expect(schema).not.toContain("classDef");
      expect(schema).not.toContain("@@");
    }
  });
});
