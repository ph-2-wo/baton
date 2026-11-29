import type { DatabaseSync } from "node:sqlite";
import {
  checkColumnNames,
  isValue,
  type Db,
  type QueryResult,
  type Row,
  type Statement,
  type Value,
} from "../shared/store/db";
import { toDbError } from "../shared/store/sqlite-errors";

// Db の query と transaction は Promise を返すので、失敗は throw ではなく reject で返す。
const settle = <T>(body: () => T) =>
  new Promise<T>((resolve) => {
    try {
      resolve(body());
    } catch (e) {
      throw toDbError(e);
    }
  });

const valueOf = (v: unknown): Value => {
  if (isValue(v)) {
    return v;
  }
  throw new Error("expected a string, a number or null in a SQLite result");
};

const rowOf = (row: Record<string, unknown>): Row =>
  Object.fromEntries(Object.entries(row).map(([c, v]) => [c, valueOf(v)]));

// 行が無くても列の名前を確かめられるよう、行からでなく stmt.columns() から取る。
function run(db: DatabaseSync, s: Statement): QueryResult {
  const stmt = db.prepare(s.sql);
  checkColumnNames(stmt.columns().map((c) => c.name));
  return { rows: stmt.all(...s.params).map(rowOf) };
}

// BEGIN（DEFERRED）で始めると、読んだ後に別の接続が書いていれば、書き込みへ上げられずに失敗する。
// 根拠は SQLite の文書（https://www.sqlite.org/lang_transaction.html ）。
// 失敗で SQLite が transaction を既に終えていれば、ROLLBACK は流さない（流すと元のエラーが隠れる）。
function inTransaction<T>(db: DatabaseSync, body: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = body();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    if (db.isTransaction) {
      db.exec("ROLLBACK");
    }
    throw e;
  }
}

// busyTimeout は、lock を待つ時間（ミリ秒）。
// 待っても lock を取れなければ、busy の DbError で返す。
export function sqliteDb(db: DatabaseSync, busyTimeout = 5000): Db {
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`PRAGMA busy_timeout = ${String(busyTimeout)}`);
  return {
    query: (s) => settle(() => run(db, s)),
    transaction: (statements) =>
      settle(() => inTransaction(db, () => statements.map((s) => run(db, s)))),
  };
}
