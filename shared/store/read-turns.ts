import { asc, eq } from "drizzle-orm";
import type { Db } from "./db";
import { orm } from "./orm";
import { turns } from "./schema";

export type TurnPrompt = Pick<
  typeof turns.$inferSelect,
  "turn" | "started_at" | "prompt" | "prompt_omitted"
>;

// セッションの有無は確かめない。
export function listTurnPrompts(
  db: Db,
  sessionId: string,
): Promise<TurnPrompt[]> {
  return orm(db)
    .select({
      turn: turns.turn,
      started_at: turns.started_at,
      prompt: turns.prompt,
      prompt_omitted: turns.prompt_omitted,
    })
    .from(turns)
    .where(eq(turns.session_id, sessionId))
    .orderBy(asc(turns.turn))
    .all();
}
