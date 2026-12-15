import { createContext } from "react";
import type {
  ScreenAction,
  ScreenRequest,
} from "../../../../shared/model/responses";
import type { ItemKind } from "./api";

export interface OpenedVersion {
  kind: ItemKind;
  seq: number;
}

export const OpenedVersionContext = createContext<OpenedVersion | null>(null);

export function openedViewIndex(
  item: ScreenAction | ScreenRequest,
  kind: ItemKind,
  opened: OpenedVersion | null,
): number | null {
  if (opened?.kind !== kind) {
    return null;
  }
  const at = item.chain.indexOf(opened.seq);
  return at === -1 || at === item.chain.length - 1 ? null : at;
}
