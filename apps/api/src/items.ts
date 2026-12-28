import { failure } from "../../../shared/http";
import type { ItemsResponse } from "../../../shared/model/responses";
import type { Db } from "../../../shared/store/db";
import { getItems, listItems } from "../../../shared/store/read-items";

export async function readItems(
  db: Db,
  sessionId: string,
  seq: number,
): Promise<ItemsResponse> {
  const r = await getItems(db, sessionId, seq);
  if (!r.ok) {
    throw failure(r);
  }
  return r.value;
}

export async function readItemList(
  db: Db,
  sessionId: string,
  includeDecided: boolean,
): Promise<ItemsResponse> {
  const r = await listItems(db, sessionId, includeDecided);
  if (!r.ok) {
    throw failure(r);
  }
  return r.value;
}
