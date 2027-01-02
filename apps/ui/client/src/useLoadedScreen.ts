import { useCallback, useEffect, useMemo } from "react";
import { itemAt } from "../../../../shared/diff";
import type { ScreenScope } from "../../../../shared/model/responses";
import { itemComments } from "./chainComments";
import type { CommentTarget } from "./CommentSheet";
import type { GlossaryValue } from "./Glossary";
import { setHold } from "./hold";
import { useKeyedState } from "./keyedState";
import type { Placed } from "./PcShell";
import { EMPTY_ROW, laneOpenCount } from "./rows";
import { groupTerms } from "./termPlan";
import type { OpenTerm } from "./TermSheet";
import { usePageKeys } from "./usePageKeys";
import { useReply } from "./useReply";
import { useScreenPlace, type PlaceSource } from "./useScreenPlace";
import { useViewedRow } from "./useViewedRow";
import type { OpenedFrom } from "./VersionButton";
import { useZoomViewer } from "./useZoomViewer";

export type ScreenSource =
  | { kind: "loading"; scope: ScreenScope | null }
  | { kind: "failed"; scope: ScreenScope | null; error: Error | null }
  | (PlaceSource & { kind: "loaded"; error: Error | null });

type Loaded = Extract<ScreenSource, { kind: "loaded" }>;

interface Holds {
  reply: CommentTarget | null;
  scopeOpen: boolean;
  zoom: boolean;
  term: OpenTerm | null;
  versionsOpen: boolean;
  wide: boolean;
}

const NO_TERMS: GlossaryValue["terms"] = new Map();

// term に open の時点の bodies を写して持つのは、refetch で terms の body が変わっても、開いている TermSheet の中身を変えないため。
function useScreenGlossary(loaded: Loaded | null) {
  const [term, update] = useKeyedState<OpenTerm | null>(
    loaded && { key: loaded.key, init: () => null },
  );
  const setTerm = useCallback(
    (t: OpenTerm | null) => {
      update(() => t);
    },
    [update],
  );
  const sessionId = loaded?.sessionId;
  const sources = loaded?.data.terms;
  const workspace = loaded?.data.workspace;
  const glossary = useMemo<GlossaryValue>(() => {
    const terms =
      sessionId === undefined ||
      sources === undefined ||
      workspace === undefined
        ? NO_TERMS
        : groupTerms(sources, sessionId, workspace);
    return {
      terms,
      open: (t) => {
        // open は、refetch で terms から消えた term でも呼ばれることがある。
        const bodies = terms.get(t);
        if (bodies?.length) {
          setTerm({ term: t, bodies });
        }
      },
    };
  }, [sources, workspace, sessionId, setTerm]);
  return { glossary, term, setTerm };
}

function useScreenHolds({
  reply,
  scopeOpen,
  zoom,
  term,
  versionsOpen,
  wide,
}: Holds) {
  useEffect(() => {
    setHold("reply", reply !== null && !wide);
  }, [reply, wide]);
  useEffect(() => {
    setHold("scope", scopeOpen);
  }, [scopeOpen]);
  useEffect(() => {
    setHold("zoom", zoom);
  }, [zoom]);
  useEffect(() => {
    setHold("term", term !== null);
  }, [term]);
  useEffect(() => {
    setHold("versions", versionsOpen && !wide);
  }, [versionsOpen, wide]);
  useEffect(
    () => () => {
      for (const r of ["reply", "scope", "zoom", "term", "versions"]) {
        setHold(r, false);
      }
    },
    [],
  );
}

type Place = NonNullable<ReturnType<typeof useScreenPlace>>;

function placedOf(
  { source, place, viewed: row, earlier }: ShownRow,
  reply: ReturnType<typeof useReply>,
  focus: () => void,
): Placed {
  const { data, error, scope } = source;
  const { lanes, tab, index } = place;
  return {
    head: {
      data,
      scope,
      error,
      row,
      earlier,
      onDropGone: () => {
        place.dropKept(tab);
        focus();
      },
    },
    rows: lanes[tab],
    index: index[tab],
    counts: { R: laneOpenCount(lanes.R), A: laneOpenCount(lanes.A) },
    hasComments: row.item !== null && itemComments(row.item).length > 0,
    onGo: (i) => {
      place.go(tab, i);
    },
    onTab: (t) => {
      place.remember(t, itemAt(lanes[t], index[t]).id);
    },
    onComment:
      row.item === null
        ? undefined
        : () => {
            reply.openComment(row, null);
          },
    commentOpen: reply.reply !== null,
  };
}

function useFocusRow(key: string | undefined) {
  const [focusRow, update] = useKeyedState(
    key === undefined ? null : { key, init: () => false },
  );
  return {
    focusRow: focusRow === true,
    focus: () => {
      update(() => true);
    },
    endFocus: () => {
      update(() => false);
    },
  };
}

function useShownRow(loaded: Loaded | null, place: Place | null) {
  const row = place
    ? itemAt(place.lanes[place.tab], place.index[place.tab])
    : EMPTY_ROW;
  const pick = place?.picks[row.id] ?? null;
  const shown = useViewedRow(loaded?.sessionId ?? "", row, pick, true);
  return loaded && place && { source: loaded, place, row, pick, ...shown };
}

type ShownRow = NonNullable<ReturnType<typeof useShownRow>>;

interface VersionsState {
  open: boolean;
  from: OpenedFrom | null;
}

function useVersions(key: string | undefined) {
  const [versions, update] = useKeyedState<VersionsState>(
    key === undefined
      ? null
      : { key, init: () => ({ open: false, from: null }) },
  );
  return {
    versionsOpen: versions?.open === true,
    versionsFrom: versions?.from ?? null,
    openVersions: (from: OpenedFrom | null) => {
      update((v) => ({ open: true, from: from ?? v.from }));
    },
    closeVersions: () => {
      update((v) => ({ ...v, open: false }));
    },
  };
}

export function useLoadedScreen(
  loaded: Loaded | null,
  wide: boolean,
  scopeOpen: boolean,
) {
  const place = useScreenPlace(loaded);
  const at = useShownRow(loaded, place);
  const reply = useReply(at && { key: at.source.key, row: at.viewed }, wide);
  const { zoom, openZoom } = useZoomViewer(loaded?.key);
  const { glossary, term, setTerm } = useScreenGlossary(loaded);
  const { focusRow, focus, endFocus } = useFocusRow(loaded?.key);
  const versions = useVersions(loaded?.key);
  const { versionsOpen } = versions;
  useScreenHolds({
    reply: reply.reply,
    scopeOpen,
    zoom,
    term,
    versionsOpen,
    wide,
  });
  const sheetOpen = (reply.reply !== null || versionsOpen) && !wide;
  usePageKeys(place === null || sheetOpen || scopeOpen || zoom, (by) => {
    place?.go(place.tab, place.index[place.tab] + by);
  });
  const shown = at && {
    ...at,
    placed: placedOf(at, reply, focus),
    ...versions,
    reply,
    term,
    setTerm,
    focusRow,
    endFocus,
  };
  return { glossary, openZoom, shown };
}

export type ShownScreen = NonNullable<
  ReturnType<typeof useLoadedScreen>["shown"]
>;
