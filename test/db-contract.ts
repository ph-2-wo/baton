import { beforeEach, describe, expect, it } from "vitest";
import {
  DbError,
  type Db,
  type DbFailure,
  type Statement,
} from "../shared/store/db";
import { TRIGGERS } from "../shared/store/schema-triggers";

export const SCHEMA = [
  `CREATE TABLE parents (
     id INTEGER PRIMARY KEY,
     name TEXT NOT NULL CHECK (name <> ''),
     tag TEXT,
     UNIQUE (name, tag)
   )`,
  `CREATE TABLE children (
     id INTEGER PRIMARY KEY,
     parent_id INTEGER NOT NULL REFERENCES parents (id)
   )`,
  "CREATE TABLE items (session_id TEXT NOT NULL, seq INTEGER NOT NULL)",
  ...TRIGGERS,
];

export const s = (sql: string, ...params: Statement["params"]): Statement => ({
  sql,
  params,
});
export const parent = (
  id: number,
  name: string | null,
  tag: string | null = null,
) => s("INSERT INTO parents (id, name, tag) VALUES (?, ?, ?)", id, name, tag);
export const countParents = s("SELECT COUNT(*) AS n FROM parents");

const rejection = async (p: Promise<unknown>): Promise<unknown> => {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error("did not throw");
};

export const failure = async (
  p: Promise<unknown>,
): Promise<DbFailure | null> => {
  const e = await rejection(p);
  return e instanceof DbError ? e.failure : null;
};

// open は、外部キー制約を有効にした Db を返す。
// open が前のテストと同じデータベースを返す実装でも通るよう、テストの前に表を消す。
export function describeDbContract(name: string, open: () => Promise<Db>) {
  describe(`Db on ${name}`, () => {
    let db: Db;
    beforeEach(async () => {
      db = await open();
      for (const table of ["children", "parents", "items"]) {
        await db.query(s(`DROP TABLE IF EXISTS ${table}`));
      }
      for (const sql of SCHEMA) {
        await db.query(s(sql));
      }
    });

    it("returns rows keyed by the column names, in the order of the columns", async () => {
      await db.transaction([parent(2, "b", "x"), parent(1, "a")]);
      const { rows } = await db.query(
        s("SELECT name, id, tag FROM parents ORDER BY id"),
      );
      expect(rows).toEqual([
        { name: "a", id: 1, tag: null },
        { name: "b", id: 2, tag: "x" },
      ]);
      expect(rows.map((r) => Object.keys(r))).toEqual([
        ["name", "id", "tag"],
        ["name", "id", "tag"],
      ]);
    });

    it("returns the rows of RETURNING, and no rows for a statement without results", async () => {
      expect(
        await db.query(
          s(
            "INSERT INTO parents (id, name) VALUES (1, 'a') RETURNING id, name",
          ),
        ),
      ).toEqual({ rows: [{ id: 1, name: "a" }] });
      expect(await db.query(parent(2, "b"))).toEqual({ rows: [] });
      expect(await db.query(s("SELECT id FROM parents WHERE id = 9"))).toEqual({
        rows: [],
      });
    });

    it("runs a transaction in the given order, lets a statement read what an earlier one wrote, and returns one result per statement", async () => {
      const results = await db.transaction([
        s("INSERT INTO parents (id, name) VALUES (1, 'a') RETURNING id"),
        s("INSERT INTO children (id, parent_id) VALUES (1, 1)"),
        s("SELECT COUNT(*) AS n FROM children"),
      ]);
      expect(results).toEqual([
        { rows: [{ id: 1 }] },
        { rows: [] },
        { rows: [{ n: 1 }] },
      ]);
    });

    it("rolls back every statement of a transaction when one of them fails", async () => {
      await rejection(
        db.transaction([parent(1, "a"), parent(2, "b"), parent(1, "c")]),
      );
      expect(await db.query(countParents)).toEqual({ rows: [{ n: 0 }] });
    });

    it("runs nothing and returns no results for an empty transaction", async () => {
      expect(await db.transaction([])).toEqual([]);
    });

    it("throws a unique failure with the table and the columns of the constraint, in a query and in a transaction", async () => {
      await db.transaction([parent(1, "a", "x")]);
      expect(await failure(db.query(parent(1, "b")))).toEqual({
        kind: "unique",
        table: "parents",
        columns: ["id"],
      });
      expect(
        await failure(db.transaction([parent(2, "c"), parent(3, "a", "x")])),
      ).toEqual({ kind: "unique", table: "parents", columns: ["name", "tag"] });
    });

    it("throws a not_null failure with the table and the column, in a query and in a transaction", async () => {
      const expected = { kind: "not_null", table: "parents", column: "name" };
      expect(await failure(db.query(parent(1, null)))).toEqual(expected);
      expect(await failure(db.transaction([parent(1, null)]))).toEqual(
        expected,
      );
    });

    it("throws a seq taken by items_seq_taken as a unique failure on items (session_id, seq)", async () => {
      const item = s("INSERT INTO items (session_id, seq) VALUES ('s', 1)");
      await db.query(item);
      expect(await failure(db.transaction([item]))).toEqual({
        kind: "unique",
        table: "items",
        columns: ["session_id", "seq"],
      });
    });

    it("throws CHECK and FOREIGN KEY violations and SQL errors as they are, not as a DbError", async () => {
      const thrown = await Promise.all(
        [
          parent(1, ""),
          s("INSERT INTO children (id, parent_id) VALUES (1, 9)"),
          s("SELEC 1"),
        ].map((statement) => rejection(db.query(statement))),
      );
      expect(thrown.map((e) => e instanceof DbError)).toEqual([
        false,
        false,
        false,
      ]);
      expect(String(thrown[0])).toMatch(/CHECK constraint failed/u);
      expect(String(thrown[1])).toMatch(/FOREIGN KEY constraint failed/u);
      expect(String(thrown[2])).toMatch(/syntax error/u);
    });

    it("refuses a result with the same column name twice in a query, even without rows", async () => {
      await expect(
        db.query(s("SELECT id AS a, name AS a FROM parents")),
      ).rejects.toThrow("expected distinct column names");
    });

    it("refuses a column name of only digits among two or more columns, in a query and in a transaction, and allows it alone", async () => {
      const mixed = s("SELECT 1 AS '1', 2 AS b");
      await expect(db.query(mixed)).rejects.toThrow("only digits");
      await expect(db.transaction([mixed])).rejects.toThrow("only digits");
      expect(await db.query(s("SELECT 1 AS '1'"))).toEqual({
        rows: [{ "1": 1 }],
      });
    });
  });
}
