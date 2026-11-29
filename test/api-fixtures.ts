import { setup } from "./helpers";
import { sqliteDb } from "../local/sqlite-db";
import { migratedDatabase } from "./sqlite-db";

// cutIn に渡す関数は、cutIn を呼んだ後の何回目の transaction の呼び出しかを、0 から数えた数で受ける。
// raw.exec で実行する SQL は pending_item_keys を作り直さないので、setup の checkSync に false を渡す。
export function racingCalls() {
  const raw = migratedDatabase();
  const db = sqliteDb(raw);
  let cut: ((n: number) => string | null) | null = null;
  let n = 0;
  const racingDb = {
    ...db,
    async transaction(statements: Parameters<typeof db.transaction>[0]) {
      const sql = cut?.(n++) ?? null;
      if (sql === null) {
        cut = null;
      } else {
        raw.exec(sql);
      }
      return db.transaction(statements);
    },
  };
  const t = setup(raw, () => racingDb, false);
  const cutIn = (next: (n: number) => string | null) => {
    cut = next;
    n = 0;
  };
  const cutInOnce = (sql: string) => {
    cutIn((i) => (i === 0 ? sql : null));
  };
  return { raw, agent: t.agent, cutIn, cutInOnce };
}
