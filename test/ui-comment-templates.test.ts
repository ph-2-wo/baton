import { describe, expect, it } from "vitest";
import {
  COMMENT_TEMPLATE_MAX_COUNT,
  COMMENT_TEMPLATE_MAX_LENGTH,
} from "../shared/model/limits";
import { NOW, S, UI_ORIGIN, allow, setup } from "./helpers";
import { OTHER } from "./terms-fixtures";
import { handleRequest } from "../apps/ui/src/ui";

const base = (session = S) => `/sessions/${session}/comment-templates`;

type T = ReturnType<typeof setup>;

const dataTemplates = async (t: T, session = S) =>
  (await t.ui("GET", `/sessions/${session}/data`)).body.comment_templates;

const add = async (t: T, body: string, session = S) =>
  (await t.ui("POST", base(session), { body })).body.id as number;

describe("comment templates in the screen data", () => {
  it("lists the templates in the order they were made, for every session's screen", async () => {
    const t = setup();
    await t.turn();
    await t.agent.turn({ workspace: "o/other" }, OTHER);
    const first = await add(t, "一つ目");
    const second = await add(t, "二つ目", OTHER);
    const expected = [
      { id: first, body: "一つ目" },
      { id: second, body: "二つ目" },
    ];
    expect(await dataTemplates(t)).toEqual(expected);
    expect(await dataTemplates(t, OTHER)).toEqual(expected);
  });

  it("returns an empty list when there is none", async () => {
    const t = setup();
    await t.turn();
    expect(await dataTemplates(t)).toEqual([]);
  });
});

describe("making, editing and deleting a comment template", () => {
  it("makes one and returns its id and body", async () => {
    const t = setup();
    await t.turn();
    expect(await t.ui("POST", base(), { body: "厳密な言葉で" })).toEqual({
      status: 201,
      body: { id: expect.any(Number), body: "厳密な言葉で" },
    });
  });

  it("accepts a body of exactly the length limit and refuses one character more", async () => {
    const t = setup();
    await t.turn();
    expect(
      (
        await t.ui("POST", base(), {
          body: "あ".repeat(COMMENT_TEMPLATE_MAX_LENGTH),
        })
      ).status,
    ).toBe(201);
    expect(
      await t.ui("POST", base(), {
        body: "あ".repeat(COMMENT_TEMPLATE_MAX_LENGTH + 1),
      }),
    ).toMatchObject({ status: 400, body: { field: "body" } });
    expect(await dataTemplates(t)).toHaveLength(1);
  });

  it("refuses making one when the upper limit of templates not deleted exists, and allows it again after one is deleted", async () => {
    const t = setup();
    await t.turn();
    const insert = t.raw.prepare(
      "INSERT INTO comment_templates (body, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?)",
    );
    insert.run("消した", NOW, NOW, NOW);
    for (let i = 0; i < COMMENT_TEMPLATE_MAX_COUNT; i++) {
      insert.run(`定型文${String(i)}`, NOW, NOW, null);
    }
    expect(await t.ui("POST", base(), { body: "あふれる" })).toMatchObject({
      status: 409,
      body: { error: "too_many_comment_templates" },
    });
    expect(await dataTemplates(t)).toHaveLength(COMMENT_TEMPLATE_MAX_COUNT);
    const [first] = (await dataTemplates(t)) as { id: number }[];
    await t.ui("DELETE", `${base()}/${first?.id}`);
    expect((await t.ui("POST", base(), { body: "入る" })).status).toBe(201);
    expect(await dataTemplates(t)).toHaveLength(COMMENT_TEMPLATE_MAX_COUNT);
  });

  it("changes the body and keeps the order", async () => {
    const t = setup();
    await t.turn();
    const first = await add(t, "一つ目");
    const second = await add(t, "二つ目");
    expect(
      await t.ui("PATCH", `${base()}/${first}`, { body: "直した" }),
    ).toEqual({ status: 200, body: { updated_at: NOW } });
    expect(await dataTemplates(t)).toEqual([
      { id: first, body: "直した" },
      { id: second, body: "二つ目" },
    ]);
  });

  it("deletes one from the screen data but keeps the row with the time it was deleted, and cannot change or delete it again", async () => {
    const t = setup();
    await t.turn();
    const first = await add(t, "一つ目");
    const second = await add(t, "二つ目");
    expect(await t.ui("DELETE", `${base()}/${first}`)).toEqual({
      status: 200,
      body: { deleted_at: NOW },
    });
    expect(await dataTemplates(t)).toEqual([{ id: second, body: "二つ目" }]);
    expect(
      t.raw
        .prepare("SELECT body, deleted_at FROM comment_templates WHERE id = ?")
        .get(first),
    ).toEqual({ body: "一つ目", deleted_at: NOW });
    for (const call of [
      await t.ui("PATCH", `${base()}/${first}`, { body: "直す" }),
      await t.ui("DELETE", `${base()}/${first}`),
    ]) {
      expect(call).toMatchObject({
        status: 404,
        body: { error: "comment_template_not_found" },
      });
    }
  });

  it("refuses a template that does not exist, a session that does not exist, and a bad body, and writes nothing", async () => {
    const t = setup();
    await t.turn();
    const id = await add(t, "一つ目");
    expect(await t.ui("PATCH", `${base()}/99`, { body: "x" })).toMatchObject({
      status: 404,
      body: { error: "comment_template_not_found" },
    });
    expect(await t.ui("DELETE", `${base()}/99`)).toMatchObject({
      status: 404,
      body: { error: "comment_template_not_found" },
    });
    expect(await t.ui("POST", base("none"), { body: "x" })).toMatchObject({
      status: 404,
      body: { error: "session_not_found" },
    });
    for (const body of [{ body: " " }, {}, { body: "x", extra: 1 }]) {
      expect(await t.ui("POST", base(), body)).toMatchObject({ status: 400 });
      expect(await t.ui("PATCH", `${base()}/${id}`, body)).toMatchObject({
        status: 400,
      });
    }
    expect(await dataTemplates(t)).toEqual([{ id, body: "一つ目" }]);
  });

  it("refuses writes without this page's Origin and writes nothing", async () => {
    const t = setup();
    await t.turn();
    for (const headers of [{}, { origin: "https://evil.example" }] as Record<
      string,
      string
    >[]) {
      const res = await handleRequest(
        new Request(`${UI_ORIGIN}${base()}`, {
          method: "POST",
          headers,
          body: JSON.stringify({ body: "x" }),
        }),
        t.env(),
        allow,
        () => NOW,
      );
      expect(res.status).toBe(403);
    }
    expect(await dataTemplates(t)).toEqual([]);
  });
});
