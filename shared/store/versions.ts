import { inArray, sql } from "drizzle-orm";
import type { Db } from "./db";
import { orm } from "./orm";
import { dataVersions } from "./schema";

export type DataResource =
  { session: string } | "sessions" | "terms" | "comment_templates" | "examples";

// data_versions の resource の文字列は、resourceKey のほかで組み立てない。
export const resourceKey = (r: DataResource): string =>
  typeof r === "string" ? r : `session:${r.session}`;

// 画面のデータを変える書き込みは、同じ batch に bumpVersions の文を足す。
// 足し忘れは、test/helpers.ts の setup() が、agent・ui を通した書き込みの後に落とす。
export function bumpVersions(
  db: Db,
  resources: readonly [DataResource, ...DataResource[]],
) {
  const v = dataVersions;
  return orm(db)
    .insert(v)
    .values(resources.map((r) => ({ resource: resourceKey(r), version: 1 })))
    .onConflictDoUpdate({
      target: v.resource,
      set: { version: sql`${v.version} + 1` },
    });
}

const screenResources = (sessionId: string) =>
  [
    { session: sessionId },
    "sessions",
    "terms",
    "comment_templates",
    "examples",
  ] as const satisfies readonly DataResource[];

// 返す番号は screenResources の順で、行の無い resource は 0。
export async function screenVersions(
  db: Db,
  sessionId: string,
): Promise<number[]> {
  const keys = screenResources(sessionId).map(resourceKey);
  const rows = await orm(db)
    .select({ resource: dataVersions.resource, version: dataVersions.version })
    .from(dataVersions)
    .where(inArray(dataVersions.resource, keys));
  const byKey = new Map(rows.map((r) => [r.resource, r.version]));
  return keys.map((k) => byKey.get(k) ?? 0);
}
