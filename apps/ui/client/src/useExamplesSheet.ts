import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { ScreenExample } from "../../../../shared/model/responses";
import { examplePlace } from "./ExampleSheet";
import { setHold } from "./hold";
import type { ShownScreen } from "./useLoadedScreen";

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
  const i =
    shown && x.session_id === sessionId
      ? shown.place.lanes[at.tab].findIndex((r) => r.id === at.id)
      : -1;
  if (shown && i !== -1) {
    shown.place.go(at.tab, i);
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
