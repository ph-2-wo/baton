import { describe, expect, it } from "vitest";
import { NOW } from "./helpers";
import { setup } from "./constraints-fixtures";

describe("table constraints", () => {
  it("allows a session without agent or place, but not an empty one", () => {
    const { run } = setup();
    const insertSession = (
      id: string,
      agent: string | null,
      place: string | null,
    ) =>
      run(
        "INSERT INTO sessions (id, workspace, turn, created_at, agent, place) VALUES (?, 'w', 1, ?, ?, ?)",
        id,
        NOW,
        agent,
        place,
      );
    insertSession("a", null, null);
    insertSession("b", "codex", "local");
    expect(() => insertSession("c", "", null)).toThrow(/CHECK/u);
    expect(() => insertSession("d", null, "")).toThrow(/CHECK/u);
  });

  it("enforces the turns CHECKs and keys", () => {
    const { run } = setup();
    const insertTurn = (session: string, turn: number) =>
      run(
        "INSERT INTO turns (session_id, turn, started_at) VALUES (?, ?, NULL)",
        session,
        turn,
      );
    insertTurn("s", 1);
    expect(() => insertTurn("s", 0)).toThrow(/CHECK/u);
    expect(() => insertTurn("s", 1)).toThrow(/UNIQUE/u);
    expect(() => insertTurn("x", 2)).toThrow(/FOREIGN KEY/u);
  });

  it("keeps prompt_omitted 0 or 1, and no prompt when it is 1", () => {
    const { run } = setup();
    let turn = 0;
    const add = (prompt: string | null, omitted: number) =>
      run(
        "INSERT INTO turns (session_id, turn, prompt, prompt_omitted) VALUES ('s', ?, ?, ?)",
        ++turn,
        prompt,
        omitted,
      );
    add(null, 0);
    add("p", 0);
    add(null, 1);
    expect(() => add("p", 1)).toThrow(/CHECK/u);
    expect(() => add(null, 2)).toThrow(/CHECK/u);
  });

  it("allows several explanations for one word, and keeps deleted_by and deleted_at together and deleted_session_id only for the user", () => {
    const { run } = setup();
    const add = (
      deleted: [string | null, string | null, string | null] = [
        null,
        null,
        null,
      ],
    ) =>
      run(
        "INSERT INTO terms (term, body, session_id, created_at, updated_at, deleted_at, deleted_by, deleted_session_id) VALUES ('w', 'b', 's', ?, ?, ?, ?, ?)",
        NOW,
        NOW,
        ...deleted,
      );
    add();
    add();
    add([NOW, "user", "s"]);
    add([NOW, "agent", null]);
    expect(() => add([NOW, null, null])).toThrow(/CHECK/u);
    expect(() => add([null, "user", null])).toThrow(/CHECK/u);
    expect(() => add([NOW, "agent", "s"])).toThrow(/CHECK/u);
    expect(() => add([NOW, "someone", null])).toThrow(/CHECK/u);
    expect(() => add([NOW, "user", "none"])).toThrow(/FOREIGN KEY/u);
  });

  it("refuses an empty comment template body, and keeps a template without a session", () => {
    const { run } = setup();
    const add = (body: string) =>
      run(
        "INSERT INTO comment_templates (body, created_at, updated_at) VALUES (?, ?, ?)",
        body,
        NOW,
        NOW,
      );
    add("a");
    add("a");
    expect(() => add("")).toThrow(/CHECK/u);
  });
});
