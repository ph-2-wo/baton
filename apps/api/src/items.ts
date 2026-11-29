import { failure } from "../../../shared/http";
import type { ItemsResponse } from "../../../shared/model/responses";
import type { Db } from "../../../shared/store/db";
import { getAllItems, getItems } from "../../../shared/store/read-items";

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

export async function readAllItems(
  db: Db,
  sessionId: string,
): Promise<ItemsResponse> {
  const r = await getAllItems(db, sessionId);
  if (!r.ok) {
    throw failure(r);
  }
  return r.value;
}
