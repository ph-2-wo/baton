import { describe, expect, it } from "vitest";
import { NOW, S, setup } from "./helpers";
import { OTHER, bodyPath, listed, put } from "./terms-fixtures";

describe("terms in the screen data", () => {
  it("returns the explanations registered by any session, as many as the term has, without the deleted ones", async () => {
    const ctx = setup();
    const { agent, ui, turn } = ctx;
    await turn();
    await agent.turn({ workspace: "o/other" }, OTHER);
    await put(agent, "tone", "説明", OTHER);
    await put(agent, "tone", "別の説明");
    const dropped = await put(agent, "key", "消す語");
    await agent.removeTerm(dropped.body.id as number);
    const expected = [
      {
        id: expect.any(Number),
        term: "tone",
        body: "説明",
        workspace: "o/other",
        session_id: OTHER,
      },
      {
        id: expect.any(Number),
        term: "tone",
        body: "別の説明",
        workspace: "o/r",
        session_id: S,
      },
    ];
    expect((await ui("GET", `/sessions/${S}/data`)).body.terms).toEqual(
      expected,
    );
    expect((await ui("GET", `/sessions/${OTHER}/data`)).body.terms).toEqual(
      expected,
    );
  });

  it("returns an empty list when there is no term", async () => {
    const { ui, turn } = setup();
    await turn();
    expect((await ui("GET", `/sessions/${S}/data`)).body.terms).toEqual([]);
  });
});

describe("deleting and restoring a term body from the screen", () => {
  const dataTerms = async (ui: ReturnType<typeof setup>["ui"]) =>
    (await ui("GET", `/sessions/${S}/data`)).body.terms as { id: number }[];

  it("removes one explanation from the screen data, records that the user deleted it from this session, and restores it by the same id", async () => {
    const ctx = setup();
    const { agent, ui, turn, raw } = ctx;
    await turn();
    const first = (await put(agent, "tone", "一つ目")).body.id as number;
    const second = (await put(agent, "tone", "二つ目")).body.id as number;

    expect(await ui("DELETE", bodyPath(first))).toEqual({
      status: 200,
      body: { id: first, term: "tone", deleted_at: NOW },
    });
    expect((await dataTerms(ui)).map((t) => t.id)).toEqual([second]);
    expect(
      raw
        .prepare(
          "SELECT deleted_by, deleted_session_id FROM terms WHERE id = ?",
        )
        .get(first),
    ).toEqual({ deleted_by: "user", deleted_session_id: S });
    expect(
      (
        (await agent.terms()).body.deleted_by_user as {
          id: number;
        }[]
      ).map((t) => t.id),
    ).toEqual([first]);

    expect(await ui("POST", `${bodyPath(first)}/restoration`)).toEqual({
      status: 201,
      body: { id: first, term: "tone" },
    });
    expect((await dataTerms(ui)).map((t) => t.id)).toEqual([first, second]);
    expect((await agent.terms()).body.deleted_by_user).toEqual([]);
  });

  it("refuses deleting an explanation that does not exist or is already deleted, and restoring one that is not deleted", async () => {
    const { agent, ui, turn } = setup();
    await turn();
    const id = (await put(agent, "tone", "説明")).body.id as number;
    expect(await ui("DELETE", bodyPath(99))).toMatchObject({
      status: 404,
      body: { error: "term_not_found" },
    });
    expect(await ui("POST", `${bodyPath(id)}/restoration`)).toMatchObject({
      status: 404,
      body: { error: "term_not_found" },
    });
    await ui("DELETE", bodyPath(id));
    expect(await ui("DELETE", bodyPath(id))).toMatchObject({
      status: 404,
      body: { error: "term_not_found" },
    });
  });

  it("restores only what the user deleted from this session's screen, not what the agent deleted or what was deleted from another screen", async () => {
    const ctx = setup();
    const { agent, ui, turn } = ctx;
    await turn();
    await agent.turn({ workspace: "o/other" }, OTHER);
    const byAgent = (await put(agent, "a", "エージェントが消す")).body
      .id as number;
    const fromOther = (await put(agent, "b", "別の画面で消す")).body
      .id as number;
    await agent.removeTerm(byAgent);
    await ui("DELETE", bodyPath(fromOther, OTHER));
    expect(await ui("POST", `${bodyPath(byAgent)}/restoration`)).toMatchObject({
      status: 404,
      body: { error: "term_not_found" },
    });
    expect(
      await ui("POST", `${bodyPath(fromOther)}/restoration`),
    ).toMatchObject({ status: 404, body: { error: "term_not_found" } });
    expect(await listed(agent)).toEqual([]);
    expect((await agent.restoreTerm(fromOther)).ok).toBe(true);
    expect(
      await ui("POST", `${bodyPath(fromOther, OTHER)}/restoration`),
    ).toMatchObject({ status: 404 });
  });
});
