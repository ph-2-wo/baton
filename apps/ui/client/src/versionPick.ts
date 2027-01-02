import type {
  ScreenAction,
  ScreenRequest,
} from "../../../../shared/model/responses";

// view と base は、どちらもバージョンの seq で、base が null なら比べる相手なし。
export interface VersionPick {
  view: number;
  base: number | null;
}

// null は、開いたときのバージョンと比べる相手に戻すことを表す。
export function viewPick(
  { chain, seq }: Pick<ScreenAction | ScreenRequest, "chain" | "seq">,
  view: number,
): VersionPick | null {
  return view === seq
    ? null
    : { view, base: chain[chain.indexOf(view) - 1] ?? null };
}

// key は Row の id で、無い行は、開いたときのバージョンと比べる相手で出す。
export type VersionPicks = Readonly<Record<string, VersionPick>>;

export function withPick(
  picks: VersionPicks,
  rowId: string,
  pick: VersionPick | null,
): VersionPicks {
  const { [rowId]: _before, ...rest } = picks;
  return pick === null ? rest : { ...rest, [rowId]: pick };
}
