import type { Db } from "../../../../shared/store/db";
import { listDeferrals } from "../../../../shared/store/read-deferrals";
import {
  listTurnPrompts,
  type TurnPrompt,
} from "../../../../shared/store/read-turns";
import { readItemList } from "../items";
import type { ListField } from "./fields";
import {
  deferralEntries,
  itemEntries,
  messageEntries,
  minute,
  type Entry,
} from "./timeline-entries";

const formatEntry = (e: Entry) =>
  [`${minute(e.at)} ${e.head}`, ...e.body].join("\n");

// numbers は昇順で渡す。
function ranges(numbers: number[]): string {
  const out: { from: number; to: number }[] = [];
  for (const n of numbers) {
    const last = out.at(-1);
    if (last?.to === n - 1) {
      last.to = n;
    } else {
      out.push({ from: n, to: n });
    }
  }
  return out
    .map(({ from, to }) => (from === to ? String(from) : `${from}-${to}`))
    .join(", ");
}

function gapLines(turns: TurnPrompt[]): string[] {
  const empty = turns.filter((t) => t.prompt === null);
  const missing = empty.filter((t) => t.prompt_omitted === 0);
  const notTyped = empty.length - missing.length;
  const parts = [
    ...(missing.length > 0
      ? [
          `No message text is stored for these turns: ${ranges(missing.map((t) => t.turn))}.`,
        ]
      : []),
    ...(notTyped > 0
      ? [`Turns started by an automatic notice, not by the user: ${notTyped}.`]
      : []),
  ];
  return parts.length === 0 ? [] : [parts.join(" ")];
}

export async function readTimeline(
  db: Db,
  sessionId: string,
  includeDecided: boolean,
  names: readonly ListField[],
): Promise<{ text: string; replies: number; empty: boolean }> {
  const fields = new Set(names);
  // listDeferrals と listTurnPrompts は、セッションの有無を確かめる readItemList の後に呼ぶ。
  const { items } = await readItemList(db, sessionId, includeDecided);
  const deferrals = await listDeferrals(db, sessionId, includeDecided);
  const turns = fields.has("messages")
    ? await listTurnPrompts(db, sessionId)
    : [];
  // 同じ時刻の Entry は、この配列の順のまま並ぶ。
  const entries = [
    ...turns.flatMap(messageEntries),
    ...items.flatMap((x) => itemEntries(x, fields)),
    ...deferrals.flatMap((f) => deferralEntries(f, fields)),
  ].toSorted((a, b) => Number(a.at > b.at) - Number(a.at < b.at));
  const lines = [...gapLines(turns), ...entries.map(formatEntry)];
  return {
    text: `${lines.length === 0 ? "There is nothing to show." : lines.join("\n")}\n`,
    replies: entries.filter((e) => e.type === "reply").length,
    empty: lines.length === 0,
  };
}
