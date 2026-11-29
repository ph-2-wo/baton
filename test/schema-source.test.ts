import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  generateSQLiteDrizzleJson,
  generateSQLiteMigration,
} from "drizzle-kit/api";
import { describe, expect, it } from "vitest";
import * as schema from "../shared/store/schema";
import { TRIGGERS } from "../shared/store/schema-triggers";
import { migratedDatabase } from "./sqlite-db";

const META = join(import.meta.dirname, "../apps/api/migrations/meta");

// apps/api/migrations で作ったテーブルは、drizzle-kit が出すテーブルと、次の2つが違う。
// どちらの違いも、テーブルに入る値と、SQL を実行した結果を変えない。
// 1. 一部のテーブルの CHECK には名前が無いので、checks は CHECK の式だけを返す。
// 2. 主キーの NOT NULL は、drizzle-kit は付けるが、無いテーブルもあるので、PRIMARY_KEY_WITHOUT_NOT_NULL の列では比べない。
//    terms.id・comment_templates.id は INTEGER PRIMARY KEY で rowid の別名なので、NULL を入れても値が振られる。
const PRIMARY_KEY_WITHOUT_NOT_NULL = new Set([
  "sessions.id",
  "terms.id",
  "comment_templates.id",
]);

type Row = Record<string, unknown>;
const all = (db: DatabaseSync, sql: string) => db.prepare(sql).all() as Row[];

function checks(createSql: string, table: string): string[] {
  const out: string[] = [];
  const re = /\bCHECK\s*\(/giu;
  for (let m = re.exec(createSql); m !== null; m = re.exec(createSql)) {
    let depth = 1;
    let i = re.lastIndex;
    let quoted = false;
    for (; depth > 0; i++) {
      const c = createSql[i];
      if (c === "'") {
        quoted = !quoted;
      } else if (!quoted && c === "(") {
        depth++;
      } else if (!quoted && c === ")") {
        depth--;
      }
    }
    out.push(normalize(createSql.slice(re.lastIndex, i - 1), table));
  }
  return out.toSorted();
}

const normalize = (sql: string, table: string) =>
  sql
    .split(/('[^']*')/u)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part
            .replaceAll(/["`]/gu, "")
            .replaceAll(new RegExp(String.raw`\b${table}\.`, "gu"), "")
            .replaceAll(/\s+/gu, " ")
            .replaceAll("( ", "(")
            .replaceAll(" )", ")"),
    )
    .join("")
    .trim();

function shape(db: DatabaseSync) {
  const tables = all(
    db,
    "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  const views = all(
    db,
    "SELECT name, sql FROM sqlite_master WHERE type = 'view' ORDER BY name",
  );
  const triggers = all(
    db,
    "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' ORDER BY name",
  );
  return {
    tables: Object.fromEntries(
      tables.map(({ name, sql }) => {
        const t = String(name);
        return [
          t,
          {
            columns: all(db, `PRAGMA table_xinfo("${t}")`).map((c) => ({
              name: c.name,
              type: String(c.type).toLowerCase(),
              notnull: PRIMARY_KEY_WITHOUT_NOT_NULL.has(
                `${t}.${String(c.name)}`,
              )
                ? "(not compared)"
                : c.notnull,
              default: c.dflt_value,
              pk: c.pk,
            })),
            foreignKeys: Object.values(
              Object.groupBy(all(db, `PRAGMA foreign_key_list("${t}")`), (f) =>
                String(f.id),
              ),
            )
              .map(
                (fs) =>
                  `(${(fs ?? []).map((f) => String(f.from)).join(",")}) -> ${String(fs?.[0]?.table)}(${(fs ?? []).map((f) => String(f.to)).join(",")})`,
              )
              .toSorted(),
            indexes: all(db, `PRAGMA index_list("${t}")`)
              .filter((i) => i.origin !== "pk")
              .map((i) => {
                const columns = all(
                  db,
                  `PRAGMA index_info("${String(i.name)}")`,
                )
                  .map((c) => String(c.name))
                  .join(",");
                const where = all(
                  db,
                  `SELECT sql FROM sqlite_master WHERE type = 'index' AND name = '${String(i.name)}'`,
                )[0]?.sql;
                return {
                  name: i.name,
                  origin: i.origin,
                  unique: i.unique,
                  partial: i.partial,
                  columns,
                  where:
                    typeof where === "string" && /\bWHERE\b/iu.test(where)
                      ? normalize(where.replace(/^.*?\bWHERE\b/isu, ""), t)
                      : null,
                };
              })
              .toSorted((a, b) => a.columns.localeCompare(b.columns)),
            checks: checks(String(sql), t),
          },
        ];
      }),
    ),
    views: Object.fromEntries(
      views.map(({ name, sql }) => [
        name,
        normalize(String(sql).replace(/^CREATE VIEW\s+\S+\s+AS\s+/iu, ""), ""),
      ]),
    ),
    triggers: Object.fromEntries(
      triggers.map(({ name, sql }) => [name, normalize(String(sql), "")]),
    ),
  };
}

const latestSnapshot = (): unknown => {
  const file = readdirSync(META)
    .filter((f) => f.endsWith("_snapshot.json"))
    .toSorted()
    .at(-1);
  if (file === undefined) {
    throw new Error("no drizzle-kit snapshot in apps/api/migrations/meta");
  }
  return JSON.parse(readFileSync(join(META, file), "utf8"));
};

describe("schema source", () => {
  it("the database built by all the migrations has the same tables, constraints, views and triggers as shared/store/schema.ts and shared/store/schema-triggers.ts", async () => {
    const fromSchema = new DatabaseSync(":memory:");
    const statements = await generateSQLiteMigration(
      await generateSQLiteDrizzleJson({}),
      await generateSQLiteDrizzleJson(schema),
    );
    for (const s of [...statements, ...TRIGGERS]) {
      fromSchema.exec(s);
    }
    expect(shape(migratedDatabase())).toEqual(shape(fromSchema));
  });

  it("shared/store/schema.ts matches the latest drizzle-kit snapshot, so drizzle-kit generate makes no new migration", async () => {
    expect(
      await generateSQLiteMigration(
        latestSnapshot(),
        await generateSQLiteDrizzleJson(schema),
      ),
    ).toEqual([]);
  });
});
