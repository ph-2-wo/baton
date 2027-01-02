import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { ScreenExample } from "../../../../shared/model/responses";
import { examplePlace } from "./ExampleSheet";
import { exampleItemKind } from "./ExampleStar";
import { rowHolding } from "./rows";
import { setHold } from "./hold";
import type { ShownScreen } from "./useLoadedScreen";
import { viewPick } from "./versionPick";

export interface ExamplesSheetState {
  open: boolean;
  show: () => void;
  close: () => void;
  pick: (x: ScreenExample) => void;
}

// lanes にある行へ place.go で移るのは、useScreenPlace が ScreenSource の key の替わるときにだけ URL の at を読むため。
function goTo(
  x: ScreenExample,
  sessionId: string,
  shown: ShownScreen | null,
  navigate: (path: string) => void,
) {
  const at = examplePlace(x);
  const kind = exampleItemKind(x);
  const lane = shown?.place.lanes[at.tab] ?? [];
  const row =
    x.session_id === sessionId ? rowHolding(lane, kind, x.seq) : undefined;
  if (shown && row?.item) {
    shown.place.go(at.tab, lane.indexOf(row), viewPick(row.item, x.seq));
    return;
  }
  navigate(at.path);
}

export function useExamplesSheet(
  sessionId: string,
  shown: ShownScreen | null,
  wide: boolean,
): ExamplesSheetState {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const replying = shown !== null && shown.reply.reply !== null;
  if (open && replying && wide) {
    setOpen(false);
  }
  useEffect(() => {
    setHold("examples", open);
  }, [open]);
  useEffect(
    () => () => {
      setHold("examples", false);
    },
    [],
  );
  return {
    open,
    show: () => {
      shown?.reply.setReply(null);
      shown?.closeVersions();
      setOpen(true);
    },
    close: () => {
      setOpen(false);
    },
    pick: (x) => {
      if (!wide) {
        setOpen(false);
      }
      goTo(x, sessionId, shown, (path) => {
        void navigate(path);
      });
    },
  };
}
