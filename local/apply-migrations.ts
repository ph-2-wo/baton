// applyMigrations は、失敗したら、migrationsFolder のどの migration も適用せずに投げる。
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { migrate } from "drizzle-orm/sqlite-proxy/migrator";
import type { Db, Statement } from "../shared/store/db";

export async function applyMigrations(
  db: Db,
  migrationsFolder: string,
): Promise<boolean> {
  const orm = drizzle(async (sql, params, method) => {
    const { rows } = await db.query({
      sql,
      params: params as Statement["params"],
    });
    const values = rows.map((row) => Object.values(row));
    return { rows: method === "get" ? (values[0] ?? []) : values };
  });
  let applied = false;
  await migrate(
    orm,
    async (queries) => {
      if (queries.length === 0) {
        return;
      }
      await db.transaction(queries.map((sql) => ({ sql, params: [] })));
      applied = true;
    },
    { migrationsFolder },
  );
  return applied;
}
