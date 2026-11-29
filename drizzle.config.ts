import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./shared/store/schema.ts",
  out: "./apps/api/migrations",
  // test/sqlite-db.ts は migration をファイル名の順に適用するので、timestamp で 0001_create_tables.sql の後に並べる。
  migrations: { prefix: "timestamp" },
});
