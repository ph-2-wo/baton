import { SQL, is } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { SQLiteAsyncDialect } from "drizzle-orm/sqlite-core";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import {
  isValue,
  type Db,
  type QueryResult,
  type Statement,
  type Value,
} from "./db";

type Method = "run" | "all" | "values" | "get";

function proxied(method: Method, { rows }: QueryResult): { rows: unknown[] } {
  const arrays = rows.map((r) => Object.values(r));
  if (method === "get") {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- 行が無いとき sqlite-proxy は rows の undefined を受けて undefined を返すが、型は配列だけを書く。
    return { rows: arrays[0] as unknown[] };
  }
  return { rows: arrays };
}

const statement = (sql: string, params: readonly unknown[]): Statement => ({
  sql,
  params: params.map(bindValue),
});

export const orm = (db: Db) =>
  drizzle(
    async (sql, params, method) =>
      proxied(method, await db.query(statement(sql, params))),
    async (queries) => {
      const results = await db.transaction(
        queries.map((q) => statement(q.sql, q.params)),
      );
      return results.map((r, i) => proxied(queries[i]?.method ?? "all", r));
    },
  );

export type Orm = ReturnType<typeof orm>;

interface Built {
  toSQL(): { sql: string; params: unknown[] };
}

const dialect = new SQLiteAsyncDialect();

// クエリビルダーで書けない SQL 文（例: 再帰の WITH、UNION ALL の中の LIMIT）は、表と列のオブジェクトを埋めた sql テンプレートで渡す。
// statementOf の文の結果は drizzle-orm が読まないので、呼び出し側は、Db の query が返す行を、列の名前をキーにしたオブジェクトのまま読む。
export function statementOf(q: Built | SQL): Statement {
  const { sql: text, params } = is(q, SQL) ? dialect.sqlToQuery(q) : q.toSQL();
  return statement(text, params);
}

export type RowOf<Q extends { all(): Promise<unknown[]> }> = Awaited<
  ReturnType<Q["all"]>
>[number];

export type Batched = BatchItem<"sqlite">;

// batch は Db の transaction をそのまま呼ぶので、失敗は drizzle-orm に包まれず、Db のエラーのまま届く。
// 根拠は drizzle-orm の sqlite-proxy/session.js の batch。
// drizzle-orm は、結果の列を、位置で選んだ列に対応させる。
// 同じ名前の列を 2 つ選ぶと Db の実装が投げるので、.as で名前を分ける。
export async function runBatch(
  o: Orm,
  statements: readonly Batched[],
): Promise<BatchResults> {
  const [first, ...rest] = statements;
  if (first === undefined) {
    return { statements, results: [] };
  }
  return { statements, results: await o.batch([first, ...rest]) };
}

export interface BatchResults {
  statements: readonly Batched[];
  results: readonly unknown[];
}

// 結果の型は確かめていない。
// drizzle-orm の batch が i 番目の結果を i 番目の文の形（_.result）で返すことに頼る（BatchResponse）。
// 並べ方が実行時に決まるので、型を位置で付けられない。
export function resultOf<Q extends Batched>(
  { statements, results }: BatchResults,
  q: Q,
): Q["_"]["result"] {
  const at = statements.indexOf(q);
  if (at === -1) {
    throw new Error("expected the statement in the batch");
  }
  return results[at];
}

const bindValue = (p: unknown): Value => {
  if (isValue(p)) {
    return p;
  }
  throw new Error("expected a string, a number or null to bind");
};

// drizzle-orm の型は RETURNING の行が必ずあるとするが、条件に合う行が無ければ undefined が返る。
export const returnedRow = <T>(q: {
  get(): Promise<T>;
}): Promise<T | undefined> => q.get();
