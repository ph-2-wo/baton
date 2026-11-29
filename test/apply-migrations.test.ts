import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { applyMigrations } from "../local/apply-migrations";
import { sqliteDb } from "../local/sqlite-db";
import { migratedDatabase } from "./sqlite-db";
import { createTempDirectories } from "./temp-directories";

const newDirectory = createTempDirectories();
const MIGRATIONS = join(import.meta.dirname, "../apps/api/migrations");

const definitions = (db: DatabaseSync) =>
  db
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE name NOT LIKE '%drizzle%' ORDER BY name",
    )
    .all();

async function folderOf(statements: string[]) {
  const dir = await newDirectory();
  await mkdir(join(dir, "meta"));
  await writeFile(
    join(dir, "meta/_journal.json"),
    JSON.stringify({
      version: "7",
      dialect: "sqlite",
      entries: [
        { idx: 0, version: "6", when: 1, tag: "0001_x", breakpoints: true },
      ],
    }),
  );
  await writeFile(
    join(dir, "0001_x.sql"),
    statements.join("\n--> statement-breakpoint\n"),
  );
  return dir;
}

describe("applyMigrations", () => {
  it("makes the same definitions as the migrations that the tests use", async () => {
    const db = new DatabaseSync(":memory:");
    expect(await applyMigrations(sqliteDb(db), MIGRATIONS)).toBe(true);
    expect(definitions(db)).toEqual(definitions(migratedDatabase()));
  });

  it("applies nothing on the next call", async () => {
    const db = new DatabaseSync(":memory:");
    await applyMigrations(sqliteDb(db), MIGRATIONS);
    const before = definitions(db);
    expect(await applyMigrations(sqliteDb(db), MIGRATIONS)).toBe(false);
    expect(definitions(db)).toEqual(before);
  });

  it("applies every statement of a migration", async () => {
    const db = new DatabaseSync(":memory:");
    const dir = await folderOf(["CREATE TABLE a (x)", "CREATE TABLE b (y)"]);
    await applyMigrations(sqliteDb(db), dir);
    expect(definitions(db).map((d) => d.name)).toEqual(["a", "b"]);
  });

  it("leaves nothing of a migration when one of its statements fails", async () => {
    const db = new DatabaseSync(":memory:");
    const dir = await folderOf([
      "CREATE TABLE a (x)",
      "INSERT INTO missing VALUES (1)",
    ]);
    await expect(applyMigrations(sqliteDb(db), dir)).rejects.toThrow();
    expect(definitions(db)).toEqual([]);
  });
});
