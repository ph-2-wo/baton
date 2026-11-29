/// <reference types="node" />
// Db の実装（local/sqlite-db.ts など）は外部キー制約を常に有効にするので、ここでも有効にする。
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const DIR = join(import.meta.dirname, "../apps/api/migrations");

export function migratedDatabase(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const f of migrationFiles()) {
    applyMigration(db, f);
  }
  return db;
}

const migrationFiles = () =>
  readdirSync(DIR)
    .filter((f) => f.endsWith(".sql"))
    .toSorted();

// BEGIN と COMMIT で migration を1つずつ包むのは、その中の PRAGMA defer_foreign_keys がトランザクションの終わりまで効くため。
function applyMigration(db: DatabaseSync, file: string) {
  db.exec("BEGIN");
  try {
    db.exec(readFileSync(join(DIR, file), "utf8"));
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
