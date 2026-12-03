import { eq } from "drizzle-orm";
import { filePathsIn } from "../file-path";
import { cardContent } from "../model/card";
import { runsOnUserComputer } from "../model/place";
import type { Db, Result } from "./db";
import { orm } from "./orm";
import { cards, items, sessions } from "./schema";

async function markdownOfSession(db: Db, sessionId: string) {
  const o = orm(db);
  const [cardRows, itemRows] = await Promise.all([
    o
      .select({ body: cards.body })
      .from(cards)
      .where(eq(cards.session_id, sessionId))
      .all(),
    o
      .select({ on_ok: items.on_ok, on_ng: items.on_ng })
      .from(items)
      .where(eq(items.session_id, sessionId))
      .all(),
  ]);
  return [
    ...cardRows.flatMap(({ body }) =>
      cardContent(body).parts.flatMap((p) =>
        p.part === "text" ? [p.body] : [],
      ),
    ),
    ...itemRows.flatMap((r) => [r.on_ok ?? "", r.on_ng ?? ""]),
  ];
}

export async function linkedFilePath(
  db: Db,
  sessionId: string,
  path: string,
  serverOnUserComputer: boolean,
): Promise<Result<string>> {
  const session = await orm(db)
    .select({ place: sessions.place })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .get();
  if (session === undefined) {
    return { ok: false, error: "session_not_found" };
  }
  const linked =
    runsOnUserComputer(session.place, serverOnUserComputer) &&
    (await markdownOfSession(db, sessionId)).some((m) =>
      filePathsIn(m).includes(path),
    );
  return linked
    ? { ok: true, value: path }
    : { ok: false, error: "file_not_linked" };
}
