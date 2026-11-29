// seed を書き込みの処理（startTurn・registerAction・chooseOnScreen など）で作る。
// pending_item_keys を保つ処理が、一覧の中身を決めるため。
import { describe, expect, it } from "vitest";
import {
  approve,
  completeUserRequest,
  withdraw,
  withdrawUserRequest,
} from "../shared/store/agent-decisions";
import type { Db } from "../shared/store/db";
import { deferAction } from "../shared/store/deferrals";
import { registerAction } from "../shared/store/register-action";
import { registerUserRequest } from "../shared/store/register-request";
import {
  chooseOnScreen,
  markRequestDone,
} from "../shared/store/screen-decisions";
import { listSessions } from "../shared/store/sessions";
import { startTurn } from "../shared/store/turn";
import {
  LEGACY_SESSION_LIST_SQL,
  action,
  expectSessionListInSyncWithSource,
} from "./helpers";
import { sqliteDb } from "../local/sqlite-db";
import { migratedDatabase } from "./sqlite-db";

// minute は 0〜59 で渡す。
const at = (minute: number) =>
  `2026-10-07T01:${String(minute).padStart(2, "0")}:00.000Z`;

function setup() {
  const raw = migratedDatabase();
  const db = sqliteDb(raw);
  // createdMinute が効くのは、そのセッションの最初のターンだけ。
  const turn = async (
    id: string,
    startedMinute: number | null,
    createdMinute = 0,
  ) => {
    await startTurn(
      db,
      id,
      {
        workspace: `o/${id}`,
        ...(startedMinute === null ? {} : { ts: at(startedMinute) }),
      },
      at(createdMinute),
    );
  };
  const act = async (id: string, extra: Record<string, unknown> = {}) => {
    const r = await registerAction(
      db,
      id,
      {
        ...action("t"),
        cards: [{ key: "why", parts: [{ part: "text", body: "理由" }] }],
        ...extra,
      } as never,
      at(0),
    );
    expect(r.ok).toBe(true);
  };
  const request = async (id: string, extra: Record<string, unknown> = {}) => {
    const r = await registerUserRequest(
      db,
      id,
      { title: "t", cards: [], ...extra },
      at(0),
    );
    expect(r.ok).toBe(true);
  };
  const press = (id: string, seq: number, key: string | null) =>
    chooseOnScreen(db, id, seq, key, at(0));
  const done = (id: string, seq: number, isDone: boolean) =>
    markRequestDone(db, id, seq, isDone, at(0));
  const list = () => listSessions(db);
  const legacy = () => raw.prepare(LEGACY_SESSION_LIST_SQL).all();
  return { raw, db, turn, act, request, press, done, list, legacy };
}

const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("listSessions", () => {
  it("orders sessions without open items by the latest turn time, newest first", async () => {
    const t = setup();
    await t.turn("old", 10);
    await t.turn("old", 20);
    await t.turn("new", 40);
    await t.turn("mid", 30);
    expect(ids(await t.list())).toEqual(["new", "mid", "old"]);
    expect(await t.list()).toEqual(t.legacy());
  });

  it("uses the time of the latest turn, not the first, and ignores turns without ts", async () => {
    const t = setup();
    await t.turn("a", 10);
    await t.turn("a", 50);
    await t.turn("a", null);
    await t.turn("b", 30);
    expect(ids(await t.list())).toEqual(["a", "b"]);
    expect(await t.list()).toEqual(t.legacy());
  });

  it("puts a session whose turns have no ts at its created_at", async () => {
    const t = setup();
    await t.turn("none-early", null, 5);
    await t.turn("none-late", null, 45);
    await t.turn("turned", 30, 1);
    expect(ids(await t.list())).toEqual(["none-late", "turned", "none-early"]);
    expect(await t.list()).toEqual(t.legacy());
  });

  it("moves a session up when a newer turn starts", async () => {
    const t = setup();
    await t.turn("a", 10);
    await t.turn("b", 20);
    expect(ids(await t.list())).toEqual(["b", "a"]);
    await t.turn("a", 30);
    expect(ids(await t.list())).toEqual(["a", "b"]);
    expect(await t.list()).toEqual(t.legacy());
  });

  it("puts sessions with open actions or requests first, with their counts", async () => {
    const t = setup();
    await t.turn("quiet-new", 55);
    await t.turn("with-action", 10);
    await t.act("with-action");
    await t.act("with-action");
    await t.turn("with-request", 20);
    await t.request("with-request");
    expect(await t.list()).toEqual([
      {
        id: "with-request",
        workspace: "o/with-request",
        open_actions: 0,
        open_requests: 1,
      },
      {
        id: "with-action",
        workspace: "o/with-action",
        open_actions: 2,
        open_requests: 0,
      },
      {
        id: "quiet-new",
        workspace: "o/quiet-new",
        open_actions: 0,
        open_requests: 0,
      },
    ]);
    expect(await t.list()).toEqual(t.legacy());
  });

  it("counts both actions and requests of one session", async () => {
    const t = setup();
    await t.turn("both", 1);
    await t.act("both");
    await t.request("both");
    await t.request("both");
    expect(await t.list()).toEqual([
      { id: "both", workspace: "o/both", open_actions: 1, open_requests: 2 },
    ]);
    expect(await t.list()).toEqual(t.legacy());
  });

  it("stops counting an action when its choice is pressed and counts it again when released", async () => {
    const t = setup();
    await t.turn("s", 1);
    await t.act("s");
    expect((await t.list())[0]?.open_actions).toBe(1);
    await t.press("s", 1, "ok");
    expect((await t.list())[0]?.open_actions).toBe(0);
    expect(await t.list()).toEqual(t.legacy());
    await t.press("s", 1, null);
    expect((await t.list())[0]?.open_actions).toBe(1);
    expect(await t.list()).toEqual(t.legacy());
    await t.press("s", 1, "ok");
    expect((await t.list())[0]?.open_actions).toBe(0);
    expect(await t.list()).toEqual(t.legacy());
  });

  it("counts a re-issued action once: the withdrawn original does not count, the new one does", async () => {
    const t = setup();
    await t.turn("s", 1);
    await t.act("s");
    await t.act("s", { replaces: { seq: 1, reason: "sent_back" } });
    expect((await t.list())[0]?.open_actions).toBe(1);
    expect(await t.list()).toEqual(t.legacy());
  });

  it("counts a re-issued request once: the withdrawn original does not count, the new one does", async () => {
    const t = setup();
    await t.turn("s", 1);
    await t.request("s");
    await t.request("s", { replaces: { seq: 1, reason: "sent_back" } });
    expect((await t.list())[0]?.open_requests).toBe(1);
    expect(await t.list()).toEqual(t.legacy());
  });

  it("stops counting a request when it is marked done and counts it again when released", async () => {
    const t = setup();
    await t.turn("s", 1);
    await t.request("s");
    await t.request("s");
    expect((await t.list())[0]?.open_requests).toBe(2);
    await t.done("s", 1, true);
    expect((await t.list())[0]?.open_requests).toBe(1);
    expect(await t.list()).toEqual(t.legacy());
    await t.done("s", 1, false);
    expect((await t.list())[0]?.open_requests).toBe(2);
    expect(await t.list()).toEqual(t.legacy());
  });

  it("stops counting an action or a request the agent decided", async () => {
    const t = setup();
    await t.turn("s", 1);
    for (let i = 0; i < 4; i++) {
      await t.act("s");
    }
    for (let i = 0; i < 2; i++) {
      await t.request("s");
    }
    expect(await approve(t.db, "s", 1, {}, at(0))).toMatchObject({ ok: true });
    expect(
      await withdraw(t.db, "s", 2, { reason: "rejected" }, at(0)),
    ).toMatchObject({ ok: true });
    expect(
      await deferAction(t.db, "s", 3, { revisit_when: "後で" }, at(0)),
    ).toMatchObject({ ok: true });
    expect(await completeUserRequest(t.db, "s", 5, {}, at(0))).toMatchObject({
      ok: true,
    });
    expect((await t.list())[0]).toMatchObject({
      open_actions: 1,
      open_requests: 1,
    });
    expect(await t.list()).toEqual(t.legacy());
    expect(
      await withdrawUserRequest(t.db, "s", 6, { reason: "rejected" }, at(0)),
    ).toMatchObject({ ok: true });
    expect((await t.list())[0]).toMatchObject({
      open_actions: 1,
      open_requests: 0,
    });
    expect(await t.list()).toEqual(t.legacy());
  });

  it("does not mix counts between sessions", async () => {
    const t = setup();
    await t.turn("a", 1);
    await t.turn("b", 2);
    await t.turn("c", 3);
    await t.act("a");
    await t.request("b");
    await t.request("b");
    await t.done("b", 1, true);
    expect(
      Object.fromEntries(
        (await t.list()).map((r) => [r.id, [r.open_actions, r.open_requests]]),
      ),
    ).toEqual({
      a: [1, 0],
      b: [0, 1],
      c: [0, 0],
    });
    expect(await t.list()).toEqual(t.legacy());
  });

  it("returns an empty list when there are no sessions", async () => {
    const t = setup();
    expect(await t.list()).toEqual([]);
  });

  it("returns 30 sessions at most, keeping the open ones first even if they are old", async () => {
    const t = setup();
    for (let i = 0; i < 40; i++) {
      await t.turn(`s${String(i).padStart(2, "0")}`, 10 + i);
    }
    await t.act("s00");
    const rows = await t.list();
    expect(rows).toHaveLength(30);
    expect(rows[0]?.id).toBe("s00");
    expect(ids(rows).slice(1)).toEqual(
      Array.from(
        { length: 29 },
        (_, i) => `s${String(39 - i).padStart(2, "0")}`,
      ),
    );
    expect(rows).toEqual(t.legacy());
  });

  it("returns the newest 30 when more than 30 sessions have open items", async () => {
    const t = setup();
    for (let i = 0; i < 35; i++) {
      const id = `s${String(i).padStart(2, "0")}`;
      await t.turn(id, 10 + i);
      await t.request(id);
    }
    await t.turn("quiet-newest", 59);
    const rows = await t.list();
    expect(ids(rows)).toEqual(
      Array.from(
        { length: 30 },
        (_, i) => `s${String(34 - i).padStart(2, "0")}`,
      ),
    );
    expect(rows).toEqual(t.legacy());
  });
});

describe("listSessions and its keys", () => {
  it("has the sessions index on last_turn_at and the key tables", () => {
    const { raw } = setup();
    const indexes = raw.prepare("PRAGMA index_list(sessions)").all() as {
      name: string;
    }[];
    expect(indexes.map((i) => i.name)).toContain("sessions_last_turn_at");
    const columns = (
      raw.prepare("PRAGMA index_info(sessions_last_turn_at)").all() as {
        name: string;
      }[]
    ).map((c) => c.name);
    expect(columns).toEqual(["last_turn_at"]);
  });

  it("keeps the key tables the same as the views after a mix of writes", async () => {
    const t = setup();
    await t.turn("a", 5);
    await t.act("a");
    await t.act("a");
    await t.request("a");
    await t.press("a", 1, "ok");
    await t.turn("b", 9, 3);
    await t.request("b");
    await t.done("b", 1, true);
    await expectSessionListInSyncWithSource(t.raw);
  });
});

function failingOnMarks(db: Db): Db {
  return {
    query: (statement) => db.query(statement),
    transaction: (statements) =>
      statements.some((s) => s.sql.includes("pending_item_keys"))
        ? Promise.reject(new Error("rebuilding the marks failed"))
        : db.transaction(statements),
  };
}

const dump = (raw: ReturnType<typeof migratedDatabase>) =>
  (
    raw
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      )
      .all() as { name: string }[]
  ).map(({ name }) => [name, raw.prepare(`SELECT * FROM "${name}"`).all()]);

describe("writes that change what is open", () => {
  it("write nothing when rebuilding the marks fails, so the marks never fall out of step with the source", async () => {
    const writes: [string, (db: Db) => Promise<unknown>][] = [
      [
        "register an action",
        (db) =>
          registerAction(
            db,
            "s",
            {
              ...action("t"),
              cards: [{ key: "why", parts: [{ part: "text", body: "理由" }] }],
            } as never,
            at(0),
          ),
      ],
      [
        "re-issue an action",
        (db) =>
          registerAction(
            db,
            "s",
            {
              ...action("t"),
              cards: [{ key: "why", parts: [{ part: "text", body: "別" }] }],
              replaces: { seq: 1, reason: "sent_back" },
            } as never,
            at(0),
          ),
      ],
      [
        "register a request",
        (db) => registerUserRequest(db, "s", { title: "t", cards: [] }, at(0)),
      ],
      [
        "re-issue a request",
        (db) =>
          registerUserRequest(
            db,
            "s",
            {
              title: "t",
              cards: [],
              replaces: { seq: 2, reason: "sent_back" },
            },
            at(0),
          ),
      ],
      ["approve", (db) => approve(db, "s", 1, {}, at(0))],
      ["withdraw", (db) => withdraw(db, "s", 1, { reason: "rejected" }, at(0))],
      [
        "defer",
        (db) => deferAction(db, "s", 1, { revisit_when: "後で" }, at(0)),
      ],
      ["complete", (db) => completeUserRequest(db, "s", 2, {}, at(0))],
      [
        "withdraw a request",
        (db) => withdrawUserRequest(db, "s", 2, { reason: "rejected" }, at(0)),
      ],
      ["press", (db) => chooseOnScreen(db, "s", 1, "ok", at(0))],
      ["mark done", (db) => markRequestDone(db, "s", 2, true, at(0))],
    ];
    for (const [name, write] of writes) {
      const t = setup();
      await t.turn("s", 1);
      await t.act("s");
      await t.request("s");
      const before = dump(t.raw);
      await expect(write(failingOnMarks(t.db)), name).rejects.toThrow(
        "rebuilding the marks failed",
      );
      expect(dump(t.raw), name).toEqual(before);
    }
  });
});
