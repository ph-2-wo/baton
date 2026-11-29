import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Worker } from "node:worker_threads";
import { afterAll, describe, expect, it } from "vitest";
import type { Db } from "../shared/store/db";
import { sqliteDb } from "../local/sqlite-db";
import {
  SCHEMA,
  countParents,
  describeDbContract,
  failure,
  parent,
  s,
} from "./db-contract";

// enableForeignKeyConstraints: false で開くのは、sqliteDb が外部キー制約を有効にするかを describeDbContract で見るため。
const openNode = (): Promise<Db> =>
  Promise.resolve(
    sqliteDb(
      new DatabaseSync(":memory:", { enableForeignKeyConstraints: false }),
    ),
  );

describeDbContract("node:sqlite", openNode);

describe("Db on node:sqlite only", () => {
  const dirs: string[] = [];
  afterAll(() => {
    for (const dir of dirs) {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  const fileDb = () => {
    const dir = mkdtempSync(join(tmpdir(), "db-contract-"));
    dirs.push(dir);
    const path = join(dir, "db.sqlite");
    new DatabaseSync(path).exec(SCHEMA[0] ?? "");
    return path;
  };

  it("refuses a value that is not a string, a number or null", async () => {
    const db = await openNode();
    await expect(db.query(s("SELECT x'00' AS b"))).rejects.toThrow(
      "expected a string, a number or null in a SQLite result",
    );
  });

  it("refuses a result with the same column name twice in a transaction", async () => {
    const db = await openNode();
    await expect(db.transaction([s("SELECT 1 AS a, 2 AS a")])).rejects.toThrow(
      "expected distinct column names",
    );
  });

  it("throws a busy failure after waiting busyTimeout when another connection keeps the write lock", async () => {
    const path = fileDb();
    const other = new DatabaseSync(path);
    other.exec("BEGIN IMMEDIATE");
    const db = sqliteDb(new DatabaseSync(path), 50);
    expect(await failure(db.transaction([parent(1, "a")]))).toEqual({
      kind: "busy",
    });
    expect(await failure(db.query(parent(1, "a")))).toEqual({ kind: "busy" });
    other.exec("ROLLBACK");
    expect(await db.query(countParents)).toEqual({ rows: [{ n: 0 }] });
  });

  it("waits for the write lock and runs the transaction when another connection releases it within busyTimeout", async () => {
    const path = fileDb();
    const holder = new Worker(
      `const { workerData, parentPort } = require("node:worker_threads");
       const { DatabaseSync } = require("node:sqlite");
       const db = new DatabaseSync(workerData.path);
       db.exec("BEGIN IMMEDIATE");
       parentPort.postMessage("locked");
       Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
       db.exec("COMMIT");
       db.close();`,
      { eval: true, workerData: { path } },
    );
    await once(holder, "message");
    const db = sqliteDb(new DatabaseSync(path), 5000);
    await db.transaction([parent(1, "a")]);
    await once(holder, "exit");
    expect(await db.query(countParents)).toEqual({ rows: [{ n: 1 }] });
  });
});
