import { sql } from "drizzle-orm";
import { rowsOf, type Db } from "./db";
import { statementOf } from "./orm";
import { pendingItemKeys, sessions } from "./schema";

export interface SessionSummary {
  id: string;
  workspace: string;
  open_actions: number;
  open_requests: number;
}
// listSessions は、sessions・turns・item_decisions を全件読まない。
export async function listSessions(db: Db): Promise<SessionSummary[]> {
  const s = sessions;
  const k = pendingItemKeys;
  const open = (kind: "action" | "request") =>
    sql`(SELECT CAST(COUNT(*) AS INTEGER) FROM ${k} WHERE ${k.session_id} = ${s.id} AND ${k.item_kind} = ${kind})`;
  // listed の外の SELECT と ORDER BY が列を名前だけで書くのは、sql に埋めた列は表の名前つきで出て、listed の外からは指せないため。
  // drizzle-orm は、select を通さない sql テンプレートの行を列の名前のオブジェクトにしないので、statementOf で Db の query に渡して読む。
  const statement = statementOf(
    sql`SELECT id, workspace, open_actions, open_requests FROM (
         SELECT ${s.id}, ${s.workspace}, ${s.last_turn_at}, 1 AS has_open,
           ${open("action")} AS open_actions,
           ${open("request")} AS open_requests
         FROM ${s}
         WHERE ${s.id} IN (SELECT ${k.session_id} FROM ${k})
         UNION ALL
         SELECT * FROM (
           SELECT ${s.id}, ${s.workspace}, ${s.last_turn_at}, 0 AS has_open, 0 AS open_actions, 0 AS open_requests
           FROM ${s}
           WHERE NOT EXISTS (SELECT 1 FROM ${k} WHERE ${k.session_id} = ${s.id})
           ORDER BY ${s.last_turn_at} DESC NULLS LAST
           LIMIT 30
         ) AS without_open
       ) AS listed
       ORDER BY has_open DESC, last_turn_at DESC NULLS LAST
       LIMIT 30`,
  );
  return [...rowsOf<SessionSummary>(await db.query(statement))];
}
