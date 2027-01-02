import { describe, expect, it } from "vitest";
import { EXAMPLE_LIMITS } from "../shared/model/limits";
import { S, setup } from "./helpers";
import { migratedDatabase } from "./sqlite-db";
import { OTHER } from "./terms-fixtures";

type T = ReturnType<typeof setup>;

const mark = (t: T, seq: number, kind = "actions", session = S) =>
  t.ui("POST", `/sessions/${session}/${kind}/${seq}/example`);

const markedId = async (t: T, seq: number, kind = "actions", session = S) =>
  (await mark(t, seq, kind, session)).body.id as number;

const dataExamples = async (t: T, session = S) =>
  (await t.ui("GET", `/sessions/${session}/data`)).body.examples;

const examplePath = (id: number, session = S) =>
  `/sessions/${session}/examples/${id}`;

const examples = (...rows: [unknown, string, number, string][]) =>
  rows.map(([id, kind, seq, title]) => ({
    id,
    kind,
    session_id: S,
    workspace: "o/r",
    seq,
    title,
  }));

describe("marking an item as an example on the screen", () => {
  it("lists the marked actions, work requests and reports in the order they were marked, on every session's screen", async () => {
    const t = setup();
    await t.turn();
    await t.agent.turn({ workspace: "o/other" }, OTHER);
    await t.register("アクション");
    await t.registerRequest("作業");
    await t.registerRequest("報告", { type: "report" });
    const report = await markedId(t, 3, "user-requests");
    const act = await markedId(t, 1);
    const work = await markedId(t, 2, "user-requests");
    const expected = examples(
      [report, "report", 3, "報告"],
      [act, "action", 1, "アクション"],
      [work, "work", 2, "作業"],
    );
    expect(await dataExamples(t)).toEqual(expected);
    expect(await dataExamples(t, OTHER)).toEqual(expected);
  });

  it("returns the example it made", async () => {
    const t = setup();
    await t.turn();
    await t.register("アクション");
    expect(await mark(t, 1)).toEqual({
      status: 201,
      body: examples([expect.any(Number), "action", 1, "アクション"])[0],
    });
  });

  it("keeps one example for an item marked twice", async () => {
    const t = setup();
    await t.turn();
    await t.register("アクション");
    const first = await markedId(t, 1);
    expect(await markedId(t, 1)).toBe(first);
    expect(await dataExamples(t)).toHaveLength(1);
  });

  it("marks the version on the screen, and the re-submitted version is not marked", async () => {
    const t = setup();
    await t.turn();
    await t.register("前の版");
    await t.register("後の版", { replaces: { seq: 1, reason: "sent_back" } });
    await mark(t, 1);
    expect(await dataExamples(t)).toMatchObject([{ seq: 1, title: "前の版" }]);
  });

  it("refuses an item that does not exist", async () => {
    const t = setup();
    await t.turn();
    await t.register("アクション");
    expect(await mark(t, 1, "user-requests")).toMatchObject({
      status: 404,
      body: { error: "user_request_not_found" },
    });
    expect(await mark(t, 9)).toMatchObject({
      status: 404,
      body: { error: "action_not_found" },
    });
    expect(await dataExamples(t)).toEqual([]);
  });
});

describe("removing an example and bringing it back", () => {
  it("removes it from the list and keeps the removed row", async () => {
    const t = setup();
    await t.turn();
    await t.register("アクション");
    const id = await markedId(t, 1);
    expect(await t.ui("DELETE", examplePath(id))).toEqual({
      status: 200,
      body: { removed_at: expect.any(String) },
    });
    expect(await dataExamples(t)).toEqual([]);
    expect(
      t.raw
        .prepare("SELECT id FROM item_examples WHERE removed_at IS NOT NULL")
        .all(),
    ).toEqual([{ id }]);
  });

  it("refuses removing one that is already removed or does not exist", async () => {
    const t = setup();
    await t.turn();
    await t.register("アクション");
    const id = await markedId(t, 1);
    await t.ui("DELETE", examplePath(id));
    for (const target of [id, id + 100]) {
      expect(await t.ui("DELETE", examplePath(target))).toMatchObject({
        status: 404,
        body: { error: "example_not_found" },
      });
    }
  });

  it("brings a removed one back as a new example of the same item, at the end of the list", async () => {
    const t = setup();
    await t.turn();
    await t.register("一つ目");
    await t.register("二つ目");
    const first = await markedId(t, 1);
    const second = await markedId(t, 2);
    await t.ui("DELETE", examplePath(first));
    const back = await t.ui("POST", `${examplePath(first)}/restoration`);
    expect(back).toEqual({
      status: 201,
      body: examples([expect.any(Number), "action", 1, "一つ目"])[0],
    });
    expect(back.body.id).not.toBe(first);
    expect(await dataExamples(t)).toEqual(
      examples(
        [second, "action", 2, "二つ目"],
        [back.body.id as number, "action", 1, "一つ目"],
      ),
    );
  });

  it("refuses bringing back an example that does not exist", async () => {
    const t = setup();
    await t.turn();
    expect(await t.ui("POST", `${examplePath(1)}/restoration`)).toMatchObject({
      status: 404,
      body: { error: "example_not_found" },
    });
  });
});

describe("the upper limit of examples", () => {
  // checkSync を外すのは、setup の watch が書き込みのたびに画面のデータを全部読み、この準備が testTimeout に近づくため。
  const filled = async () => {
    const raw = migratedDatabase();
    const t = setup(raw, (db) => db, false);
    await t.turn();
    for (let i = 0; i <= EXAMPLE_LIMITS.marked; i++) {
      await t.registerRequest(`作業${String(i)}`);
    }
    for (let i = 1; i <= EXAMPLE_LIMITS.marked; i++) {
      await mark(t, i, "user-requests");
    }
    return setup(raw);
  };

  it("refuses marking over the limit, and allows it again after one is removed", async () => {
    const t = await filled();
    const over = EXAMPLE_LIMITS.marked + 1;
    expect(await mark(t, over, "user-requests")).toMatchObject({
      status: 409,
      body: { error: "too_many_examples" },
    });
    expect(await dataExamples(t)).toHaveLength(EXAMPLE_LIMITS.marked);
    const [first] = (await dataExamples(t)) as { id: number }[];
    await t.ui("DELETE", examplePath(first?.id ?? 0));
    expect((await mark(t, over, "user-requests")).status).toBe(201);
    expect(await dataExamples(t)).toHaveLength(EXAMPLE_LIMITS.marked);
  });

  it("refuses bringing one back over the limit", async () => {
    const t = await filled();
    const [first] = (await dataExamples(t)) as { id: number }[];
    const id = first?.id ?? 0;
    await t.ui("DELETE", examplePath(id));
    await mark(t, EXAMPLE_LIMITS.marked + 1, "user-requests");
    expect(await t.ui("POST", `${examplePath(id)}/restoration`)).toMatchObject({
      status: 409,
      body: { error: "too_many_examples" },
    });
  });
});
