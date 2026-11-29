// shared/store/ は HTTP に触れず、SQL は shared/store/ のファイルだけに書く。
import { type SQLiteTable, getTableConfig } from "drizzle-orm/sqlite-core";
import {
  cards,
  deferralDecisions,
  deferrals,
  itemComments,
  terms,
} from "./schema";

export type Value = string | number | null;

export const isValue = (v: unknown): v is Value =>
  typeof v === "string" || typeof v === "number" || v === null;

// params は、sql の ? に順に bind する値。
export interface Statement {
  readonly sql: string;
  readonly params: readonly Value[];
}

// Row は列の名前をキーにし、キーは列の順に並ぶ（列の名前の約束は checkColumnNames）。
export type Row = Readonly<Record<string, Value>>;

export interface QueryResult {
  readonly rows: readonly Row[];
}

// Db の実装は、結果の列の名前を checkColumnNames で確かめ、破れていれば投げる。
// 種類の分かる失敗は DbError にして投げ、種類の分からない失敗は実装のエラーのまま投げる。
// lock を取れないときは実装が待ち、待っても取れないときだけ busy の DbError を投げる。
export interface Db {
  query(statement: Statement): Promise<QueryResult>;
  // 文の並びを、並べた順に、1 つの transaction で実行する。
  // どれかが失敗すれば、全部を取り消して投げる。
  // 結果は文ごとに 1 つ、並べた順に返る。
  transaction(statements: readonly Statement[]): Promise<QueryResult[]>;
}

// unique は UNIQUE 制約の違反で、PRIMARY KEY の衝突と、番号の重なり（items_seq_taken）を含む。
// columns は、制約に書いた順。
// busy は lock の競合で、待っても lock を取れなかったもの。
export type DbFailure =
  | {
      readonly kind: "unique";
      readonly table: string;
      readonly columns: readonly string[];
    }
  | {
      readonly kind: "not_null";
      readonly table: string;
      readonly column: string;
    }
  | { readonly kind: "busy" };

export class DbError extends Error {
  override readonly name = "DbError";
  readonly failure: DbFailure;
  constructor(failure: DbFailure, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.failure = failure;
  }
}

const DIGITS_ONLY = /^\d+$/u;

// 行は列の名前をキーにしたオブジェクトなので、列の名前が重なると片方が消える。
// 数字だけの名前のキーは、JavaScript のオブジェクトでは列の順から外れて先頭に並ぶ。
// 先頭に並ぶのは "0"・"12" のような整数の形だけだが、"007" のような名前も、広めに断る。
// drizzle-orm に渡すときに、キーの順で値を並べ直すので（shared/store/orm.ts）、順が崩れると値を取り違える。
// 行をオブジェクトで受け取る実装は、重なった列を受け取る前に失っているので、重なりを見分けられないことがある。
// そのときは、列の名前を確かめる実装（local/sqlite-db.ts）で実行するテストが、重なりを見つける。
export function checkColumnNames(columns: readonly string[]): void {
  const seen = new Set<string>();
  for (const c of columns) {
    if (seen.has(c)) {
      throw new Error(`expected distinct column names, but got ${c} twice`);
    }
    seen.add(c);
  }
  const digits = columns.find((c) => DIGITS_ONLY.test(c));
  if (columns.length > 1 && digits !== undefined) {
    throw new Error(
      `expected no column name of only digits among two or more columns, but got ${digits}`,
    );
  }
}

// rowsOf は result.rows を確かめずに T として返すので、T は Statement の SQL が選ぶ列に合わせる。
// rowsOf は、再帰の WITH のようにクエリビルダーで書けない SQL の結果だけに使う。
// クエリビルダーで書ける文は、shared/store/orm.ts の orm で実行する。
// transaction の結果は分割代入で受けるので、渡した Statement より結果が少なければ throw する。
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- T は行の型を型アサーションで付ける所で、形は SQL の列で決まる。
export function rowsOf<T>(result: QueryResult | undefined): readonly T[] {
  if (result === undefined) {
    throw new Error("expected one result for each statement");
  }
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- 行の型を型アサーションで付ける所で、行の形はその文の SQL の列で決まる。
  return result.rows as readonly T[];
}

// firstRow に渡すのは、INSERT … RETURNING や COUNT(*) のように、必ず 1 行を返す文の行だけにする。
export function firstRow<T>(rows: readonly T[]): T {
  const [row] = rows;
  if (row === undefined) {
    throw new Error("expected a row");
  }
  return row;
}

// present に渡すのは、必ず 1 行を返す文の行だけにする。
export function present<T>(row: T | null): T {
  if (row === null) {
    throw new Error("expected a row");
  }
  return row;
}

export type Failure =
  | { ok: false; error: "session_not_found" }
  | { ok: false; error: "action_not_found" }
  | { ok: false; error: "user_request_not_found" }
  | { ok: false; error: "item_not_found" }
  | { ok: false; error: "deferral_not_found" }
  | { ok: false; error: "comment_not_found" }
  | { ok: false; error: "term_not_found" }
  | { ok: false; error: "comment_template_not_found" }
  | { ok: false; error: "already_decided" }
  | { ok: false; error: "replaces_not_pending" }
  | { ok: false; error: "resumes_not_pending" }
  | { ok: false; error: "too_many_pending" }
  | { ok: false; error: "too_many_comment_templates" }
  | { ok: false; error: "invalid_value"; field: string; message: string };

export type Result<T> = { ok: true; value: T } | Failure;

export const invalid = (field: string, message: string): Failure => ({
  ok: false,
  error: "invalid_value",
  field,
  message,
});

// drizzle-orm は 1 文の失敗を DrizzleQueryError で包むので、cause を辿って DbError を探す。
// transaction（drizzle-orm の batch も）の失敗は、包まれずに届く。
function failureOf(e: unknown): DbFailure | null {
  for (let x = e, depth = 0; x instanceof Error && depth < 5; depth++) {
    if (x instanceof DbError) {
      return x.failure;
    }
    x = x.cause;
  }
  return null;
}

const isUniqueConflict = (
  e: unknown,
  table: string,
  columns: readonly string[],
) => {
  const f = failureOf(e);
  return (
    f?.kind === "unique" &&
    f.table === table &&
    f.columns.length === columns.length &&
    f.columns.every((c, i) => c === columns[i])
  );
};

const isNotNull = (e: unknown, table: string, column: string) => {
  const f = failureOf(e);
  return f?.kind === "not_null" && f.table === table && f.column === column;
};

const primaryKeyColumns = (table: SQLiteTable): readonly string[] => {
  const { primaryKeys, columns } = getTableConfig(table);
  return (primaryKeys[0]?.columns ?? columns.filter((c) => c.primary)).map(
    (c) => c.name,
  );
};

// PRIMARY_KEYS は shared/store/schema.ts から読む。
// test/constraints.test.ts が、migration を適用した表と突き合わせる。
export const PRIMARY_KEYS = {
  cards: primaryKeyColumns(cards),
  deferrals: primaryKeyColumns(deferrals),
  deferral_decisions: primaryKeyColumns(deferralDecisions),
  item_comments: primaryKeyColumns(itemComments),
  terms: primaryKeyColumns(terms),
};

export const isPkConflict = (e: unknown, table: keyof typeof PRIMARY_KEYS) =>
  isUniqueConflict(e, table, PRIMARY_KEYS[table]);

// shared/store/decision-rows.ts の nextIdx が NULL を返したときに当たる。
export const isRefused = (e: unknown, table: string) =>
  isNotNull(e, table, "idx");

// items の (session_id, seq) の重なりは、schema-triggers.ts の trigger items_seq_taken が断る。
// trigger が断った失敗は、shared/store/sqlite-errors.ts が SEQ_TAKEN_FAILURE に写す。
// なので、一緒に変える。
export const SEQ_TAKEN_FAILURE = {
  kind: "unique",
  table: "items",
  columns: ["session_id", "seq"],
} as const satisfies DbFailure;

// trigger items_seq_taken は UNIQUE index（items_session_kind_seq）より先に断る。
// なので、isSeqConflict は SEQ_TAKEN_FAILURE を見る。
export const isSeqConflict = (e: unknown) =>
  isUniqueConflict(e, SEQ_TAKEN_FAILURE.table, SEQ_TAKEN_FAILURE.columns);

export const isReplacedConflict = (e: unknown) =>
  isUniqueConflict(e, "items", ["replaces_id"]);

// isDeferralRefused は、insertDeferralFrom が seq を NULL にして deferAction の batch が失敗したときに true。
export const isDeferralRefused = (e: unknown) =>
  isNotNull(e, "deferrals", "seq");

export async function sessionExists(
  db: Db,
  sessionId: string,
): Promise<boolean> {
  const { rows } = await db.query({
    sql: "SELECT 1 AS x FROM sessions WHERE id = ?",
    params: [sessionId],
  });
  return rows.length > 0;
}
