import { describe, expect, it } from "vitest";
import { TERM_LIMITS } from "../shared/model/limits";
import { deleteTermBody } from "../shared/store/terms";
import { NOW, S, setup } from "./helpers";
import { OTHER, listed, put, type Agent } from "./terms-fixtures";

const bodiesOf = async (agent: Agent) =>
  ((await listed(agent)) as { term: string; body: string }[]).map(
    ({ term, body }) => ({ term, body }),
  );

// 画面から消すルートは apps/ui/src にあるので、ユーザーが消した説明は deleteTermBody を直に呼んで作る。
const deleteAsUser = (ctx: ReturnType<typeof setup>, id: number, session = S) =>
  deleteTermBody(ctx.db, session, id, "user", NOW);

describe("terms API", () => {
  it("registers a term and lists every explanation in the order of the words, with its id and the workspace of the session that registered it", async () => {
    const { agent, turn } = setup();
    await turn();
    await agent.turn({ workspace: "o/other" }, OTHER);
    const saved = await put(agent, "tone", "意味を表す語");
    expect(saved).toMatchObject({
      ok: true,
      body: { term: "tone", updated_at: NOW },
    });
    await put(agent, "API", "エージェントの口", OTHER);
    const terms = await listed(agent);
    expect(terms).toEqual([
      {
        id: expect.any(Number),
        term: "API",
        body: "エージェントの口",
        workspace: "o/other",
      },
      {
        id: saved.body.id,
        term: "tone",
        body: "意味を表す語",
        workspace: "o/r",
      },
    ]);
    expect(await listed(agent, OTHER)).toEqual(terms);
  });

  it("adds an explanation when the same term is registered again, in the order of registration, and keeps each session", async () => {
    const { agent, turn, raw } = setup();
    await turn();
    await agent.turn({ workspace: "o/other" }, OTHER);
    await put(agent, "tone", "古い説明");
    await put(agent, "tone", "別のセッションでの説明", OTHER);
    expect(await listed(agent)).toEqual([
      {
        id: expect.any(Number),
        term: "tone",
        body: "古い説明",
        workspace: "o/r",
      },
      {
        id: expect.any(Number),
        term: "tone",
        body: "別のセッションでの説明",
        workspace: "o/other",
      },
    ]);
    expect(
      raw.prepare("SELECT session_id FROM terms ORDER BY id").all(),
    ).toEqual([{ session_id: S }, { session_id: OTHER }]);
  });

  it("edits the body by id and keeps the word and the session that registered it", async () => {
    const { agent, turn, raw } = setup();
    await turn();
    await agent.turn({ workspace: "o/other" }, OTHER);
    const { body } = await put(agent, "tone", "古い説明");
    await put(agent, "tone", "ほかの説明", OTHER);
    expect(
      await agent.editTerm(
        body.id as number,
        {
          body: "直した説明",
        },
        OTHER,
      ),
    ).toEqual({
      ok: true,
      body: { id: body.id, term: "tone", updated_at: NOW },
    });
    expect(await bodiesOf(agent)).toEqual([
      { term: "tone", body: "直した説明" },
      { term: "tone", body: "ほかの説明" },
    ]);
    expect(
      raw
        .prepare("SELECT session_id FROM terms WHERE id = ?")
        .get(body.id as number),
    ).toEqual({ session_id: S });
  });

  it("deletes one explanation by id from the list but keeps its row, and brings it back with the same id", async () => {
    const { agent, turn, raw } = setup();
    await turn();
    const tone = await put(agent, "tone", "説明");
    await put(agent, "tone", "もう1つの説明");
    expect(await agent.removeTerm(tone.body.id as number)).toEqual({
      ok: true,
      body: { id: tone.body.id, term: "tone", deleted_at: NOW },
    });
    expect(await bodiesOf(agent)).toEqual([
      { term: "tone", body: "もう1つの説明" },
    ]);
    expect(
      raw
        .prepare(
          "SELECT deleted_by, deleted_session_id FROM terms WHERE id = ?",
        )
        .get(tone.body.id as number),
    ).toEqual({
      deleted_by: "agent",
      deleted_session_id: null,
    });
    expect(await agent.restoreTerm(tone.body.id as number)).toEqual({
      ok: true,
      body: { id: tone.body.id, term: "tone" },
    });
    expect(await bodiesOf(agent)).toEqual([
      { term: "tone", body: "説明" },
      { term: "tone", body: "もう1つの説明" },
    ]);
    expect(
      raw
        .prepare("SELECT deleted_at, deleted_by FROM terms WHERE id = ?")
        .get(tone.body.id as number),
    ).toEqual({
      deleted_at: null,
      deleted_by: null,
    });
  });

  it("returns term_not_found for an id that does not exist, is already deleted (delete, edit) or is not deleted (restoration)", async () => {
    const { agent, turn } = setup();
    await turn();
    expect(await agent.removeTerm(99)).toMatchObject({
      status: 404,
      body: { error: "term_not_found" },
    });
    expect(await agent.editTerm(99, { body: "説明" })).toMatchObject({
      status: 404,
      body: { error: "term_not_found" },
    });
    expect(await agent.restoreTerm(99)).toMatchObject({
      status: 404,
      body: { error: "term_not_found" },
    });
    const { body } = await put(agent, "tone", "説明");
    const id = body.id as number;
    expect(await agent.restoreTerm(id)).toMatchObject({
      status: 404,
      body: { error: "term_not_found" },
    });
    await agent.removeTerm(id);
    expect(await agent.removeTerm(id)).toMatchObject({
      status: 404,
      body: { error: "term_not_found" },
    });
    expect(await agent.editTerm(id, { body: "直す" })).toMatchObject({
      status: 404,
      body: { error: "term_not_found" },
    });
  });

  it("takes a word that is only digits, with a slash or Japanese, because explanations are pointed at by id on another path", async () => {
    const { agent, turn } = setup();
    await turn();
    for (const term of ["12", "CI/CD", "用語集", "100%?#"]) {
      const { body } = await put(agent, term, "説明");
      expect(await agent.removeTerm(body.id as number)).toMatchObject({
        ok: true,
        body: { term },
      });
    }
    expect(await listed(agent)).toEqual([]);
  });

  it("returns the explanations the user deleted under deleted_by_user, apart from terms, and not the ones the agent deleted", async () => {
    const ctx = setup();
    const { agent, turn } = ctx;
    await turn();
    await agent.turn({ workspace: "o/other" }, OTHER);
    const byUser = await put(agent, "tone", "ユーザーが消す", OTHER);
    const byAgent = await put(agent, "key", "エージェントが消す");
    await put(agent, "tone", "残る");
    await deleteAsUser(ctx, byUser.body.id as number, S);
    await agent.removeTerm(byAgent.body.id as number);
    const r = await agent.terms();
    expect(r.body.terms).toEqual([
      { id: expect.any(Number), term: "tone", body: "残る", workspace: "o/r" },
    ]);
    expect(r.body.deleted_by_user).toEqual([
      {
        id: byUser.body.id,
        term: "tone",
        body: "ユーザーが消す",
        workspace: "o/other",
        deleted_at: NOW,
      },
    ]);
  });

  it("records the session of the screen the user deleted from, and brings the explanation back by restoration", async () => {
    const ctx = setup();
    const { agent, turn, raw } = ctx;
    await turn();
    const { body } = await put(agent, "tone", "説明");
    await deleteAsUser(ctx, body.id as number);
    expect(
      raw
        .prepare(
          "SELECT deleted_by, deleted_session_id FROM terms WHERE id = ?",
        )
        .get(body.id as number),
    ).toEqual({
      deleted_by: "user",
      deleted_session_id: S,
    });
    await agent.restoreTerm(body.id as number);
    expect(await bodiesOf(agent)).toEqual([{ term: "tone", body: "説明" }]);
    expect((await agent.terms()).body.deleted_by_user).toEqual([]);
  });

  it("accepts a term the user deleted and says so in the response, for PUT and for terms sent with an action and a request", async () => {
    const ctx = setup();
    const { agent, turn, register, registerRequest } = ctx;
    await turn();
    const { body } = await put(agent, "tone", "消される説明");
    await deleteAsUser(ctx, body.id as number);
    const notice = [{ id: body.id, term: "tone", deleted_at: NOW }];

    const again = await put(agent, "tone", "登録し直す");
    expect(again).toMatchObject({
      ok: true,
      body: { term: "tone", user_deleted: notice },
    });
    expect(
      (
        await register("a", {
          terms: [{ term: "tone", body: "アクションから" }],
        })
      ).body,
    ).toMatchObject({ user_deleted: notice });
    expect(
      (
        await registerRequest("r", {
          terms: [{ term: "tone", body: "依頼から" }],
        })
      ).body,
    ).toMatchObject({ user_deleted: notice });
    expect(await bodiesOf(agent)).toEqual([
      { term: "tone", body: "登録し直す" },
      { term: "tone", body: "アクションから" },
      { term: "tone", body: "依頼から" },
    ]);
  });

  it("adds no user_deleted to the response when the user deleted nothing of the term", async () => {
    const { agent, turn, register } = setup();
    await turn();
    expect((await put(agent, "tone", "説明")).body).not.toHaveProperty(
      "user_deleted",
    );
    expect(
      (await register("a", { terms: [{ term: "tone", body: "別" }] })).body,
    ).not.toHaveProperty("user_deleted");
  });

  it("returns session_not_found before the session has started, and records nothing", async () => {
    const { agent, raw } = setup();
    expect(await put(agent, "tone", "説明")).toMatchObject({
      status: 404,
      body: { error: "session_not_found" },
    });
    expect(await agent.removeTerm(1)).toMatchObject({
      status: 404,
      body: { error: "session_not_found" },
    });
    expect(await agent.editTerm(1, { body: "説明" })).toMatchObject({
      status: 404,
      body: { error: "session_not_found" },
    });
    expect(await agent.restoreTerm(1)).toMatchObject({
      status: 404,
      body: { error: "session_not_found" },
    });
    expect(await agent.terms()).toMatchObject({
      status: 404,
      body: { error: "session_not_found" },
    });
    expect(raw.prepare("SELECT COUNT(*) AS n FROM terms").get()).toEqual({
      n: 0,
    });
  });

  it("rejects an edit with an empty body and an edit that names a field other than body, with 400 naming the field", async () => {
    const { agent, turn } = setup();
    await turn();
    expect(await agent.editTerm(1, { body: "" })).toMatchObject({
      status: 400,
      body: { field: "body" },
    });
    expect(await agent.editTerm(1, { body: "説明", term: "x" })).toMatchObject({
      status: 400,
      body: { field: "term" },
    });
  });
});

describe("terms sent with a registration", () => {
  it("registers the terms of an action and of a request together with them", async () => {
    const { agent, turn, register, registerRequest } = setup();
    await turn();
    expect(
      (await register("a", { terms: [{ term: "tone", body: "意味を表す語" }] }))
        .ok,
    ).toBe(true);
    expect(
      (
        await registerRequest("r", {
          terms: [
            { term: "key", body: "注目の語" },
            { term: "tone", body: "更新" },
          ],
        })
      ).ok,
    ).toBe(true);
    expect(await bodiesOf(agent)).toEqual([
      { term: "key", body: "注目の語" },
      { term: "tone", body: "意味を表す語" },
      { term: "tone", body: "更新" },
    ]);
  });

  it("records no term when the registration is refused", async () => {
    const { agent, turn, register, registerRequest, raw } = setup();
    await turn();
    expect(
      await register("a", {
        replaces: { seq: 9, reason: "sent_back" },
        terms: [{ term: "tone", body: "説明" }],
      }),
    ).toMatchObject({ status: 409 });
    expect(
      await registerRequest("r", {
        replaces: { seq: 9, reason: "sent_back" },
        terms: [{ term: "tone", body: "説明" }],
      }),
    ).toMatchObject({ status: 409 });
    expect(
      await register("a", { terms: [{ term: " tone", body: "説明" }] }),
    ).toMatchObject({ status: 400, body: { field: "terms[0].term" } });
    expect(await agent.pending()).toMatchObject({
      body: { actions: [], requests: [] },
    });
    expect(raw.prepare("SELECT COUNT(*) AS n FROM terms").get()).toEqual({
      n: 0,
    });
  });

  it("adds the explanation again with a replacing action, without error", async () => {
    const { agent, turn, register } = setup();
    await turn();
    await register("a", { terms: [{ term: "tone", body: "最初" }] });
    expect(
      (
        await register("a2", {
          replaces: { seq: 1, reason: "sent_back" },
          terms: [{ term: "tone", body: "直した" }],
        })
      ).ok,
    ).toBe(true);
    expect(await bodiesOf(agent)).toEqual([
      { term: "tone", body: "最初" },
      { term: "tone", body: "直した" },
    ]);
  });

  it("rejects more than TERM_LIMITS.perRegistration terms and the same term twice, naming where", async () => {
    const { turn, register, registerRequest } = setup();
    await turn();
    const many = Array.from(
      { length: TERM_LIMITS.perRegistration + 1 },
      (_, i) => ({ term: `t${i}`, body: "説明" }),
    );
    expect(await register("a", { terms: many })).toMatchObject({
      status: 400,
      body: { error: "invalid_value", field: "terms" },
    });
    expect(
      (
        await register("a", {
          terms: many.slice(0, TERM_LIMITS.perRegistration),
        })
      ).ok,
    ).toBe(true);
    const twice = [
      { term: "x", body: "1" },
      { term: "x", body: "2" },
    ];
    expect(await registerRequest("r", { terms: twice })).toMatchObject({
      status: 400,
      body: { field: "terms[1].term" },
    });
  });
});
