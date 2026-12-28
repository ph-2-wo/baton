import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { DeferralDetail } from "../model/actions";
import type { Db } from "./db";
import { orm, type Orm, type RowOf } from "./orm";
import { notNull } from "./read-rows";
import { deferralDecisions, deferrals, items } from "./schema";

const deferralRows = (o: Orm, sessionId: string, includeDecided: boolean) => {
  const f = deferrals;
  const d = deferralDecisions;
  const from = alias(items, "from_item");
  const resumed = alias(items, "resumed_item");
  return o
    .select({
      seq: f.seq,
      title: f.title,
      revisit_when: f.revisit_when,
      // seq の列を 2 つ以上選ぶと、結果の行で片方が消えるので、名前を変える。
      from_action_seq: sql<number | null>`${from.seq}`.as("from_action_seq"),
      created_at: f.created_at,
      created_turn: f.created_turn,
      kind: d.kind,
      reason: d.reason,
      resumed_seq: sql<number | null>`${resumed.seq}`.as("resumed_seq"),
      note: d.note,
      decided_at: d.decided_at,
      decided_turn: d.decided_turn,
    })
    .from(f)
    .leftJoin(d, and(eq(d.session_id, f.session_id), eq(d.seq, f.seq)))
    .leftJoin(from, eq(from.id, f.from_item_id))
    .leftJoin(resumed, eq(resumed.id, d.resumed_item_id))
    .where(
      and(
        eq(f.session_id, sessionId),
        includeDecided ? undefined : isNull(d.seq),
      ),
    )
    .orderBy(asc(f.seq));
};

const toDeferralDetail = ({
  kind,
  reason,
  resumed_seq,
  note,
  decided_at,
  decided_turn,
  ...deferral
}: RowOf<ReturnType<typeof deferralRows>>): DeferralDetail => ({
  ...deferral,
  decision:
    kind === null
      ? null
      : {
          kind,
          reason,
          resumed_seq,
          note,
          decided_at: notNull(decided_at, "decided_at"),
          decided_turn: notNull(decided_turn, "decided_turn"),
        },
});

// セッションの有無は確かめない。
export async function listDeferrals(
  db: Db,
  sessionId: string,
  includeDecided: boolean,
): Promise<DeferralDetail[]> {
  const rows = await deferralRows(orm(db), sessionId, includeDecided).all();
  return rows.map(toDeferralDetail);
}
