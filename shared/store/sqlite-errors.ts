// SQLite を使う Db の実装は、どれもエラーを投げる前に toDbError を通す。
// Db の実装によっては SQLite のエラーの message の前後に別の文字列が付くので、message の中を探す。
import { DbError, SEQ_TAKEN_FAILURE, type DbFailure } from "./db";
import { SEQ_TAKEN } from "./schema-triggers";

// items_seq_taken は、(session_id, seq) の UNIQUE 制約の違反として返す。
// trigger を UNIQUE 制約に置き換えた後も、呼ぶ側には同じ種類で届くようにするため。
const RAISED: readonly (readonly [string, DbFailure])[] = [
  [SEQ_TAKEN, SEQ_TAKEN_FAILURE],
];

// "UNIQUE constraint failed: <表>.<列>, <表>.<列>"。
const UNIQUE = /UNIQUE constraint failed: (\w+\.\w+(?:, \w+\.\w+)*)/u;
// "NOT NULL constraint failed: <表>.<列>"。
const NOT_NULL = /NOT NULL constraint failed: (\w+)\.(\w+)/u;
// BUSY は、別の接続が lock を持っていて待っても取れなかったときの SQLITE_BUSY の message。
// SQLITE_LOCKED の database table is locked は、同じ接続の中の衝突なので busy にしない。
// 出典は SQLite の Result and Error Codes。
const BUSY = "database is locked";

function uniqueOf(message: string): DbFailure | null {
  const list = UNIQUE.exec(message)?.[1];
  if (list === undefined) {
    return null;
  }
  const pairs = list.split(", ").map((p) => p.split("."));
  const table = pairs[0]?.[0];
  if (table === undefined || pairs.some(([t]) => t !== table)) {
    return null;
  }
  // 列は UNIQUE の正規表現が必ず捕まえるので、既定の空の文字列にはならない。
  return { kind: "unique", table, columns: pairs.map(([, c = ""]) => c) };
}

function notNullOf(message: string): DbFailure | null {
  const m = NOT_NULL.exec(message);
  return m?.[1] === undefined || m[2] === undefined
    ? null
    : { kind: "not_null", table: m[1], column: m[2] };
}

const raisedOf = (message: string): DbFailure | null =>
  RAISED.find(([text]) => message.includes(text))?.[1] ?? null;

const busyOf = (message: string): DbFailure | null =>
  message.includes(BUSY) ? { kind: "busy" } : null;

function messagesOf(e: unknown): string[] {
  const out: string[] = [];
  for (let x = e, depth = 0; x instanceof Error && depth < 5; depth++) {
    out.push(x.message);
    x = x.cause;
  }
  return out;
}

function sqliteFailure(e: unknown): DbFailure | null {
  for (const m of messagesOf(e)) {
    const f = raisedOf(m) ?? uniqueOf(m) ?? notNullOf(m) ?? busyOf(m);
    if (f !== null) {
      return f;
    }
  }
  return null;
}

// toDbError は投げずに返し、投げるのは呼ぶ側。
export function toDbError(e: unknown): unknown {
  const f = sqliteFailure(e);
  return f === null ? e : new DbError(f, e);
}
