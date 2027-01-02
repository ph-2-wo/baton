import type { ExamplesSheetState } from "./useExamplesSheet";
import type { ShownScreen } from "./useLoadedScreen";
import type { OpenedFrom, VersionsOpener } from "./VersionButton";
import type { VersionPick } from "./versionPick";

export interface VersionSheetState {
  open: boolean;
  from: OpenedFrom | null;
  show: VersionsOpener;
  close: () => void;
  pick: (pick: VersionPick | null) => void;
}

// 840px 以上では、コメントと良い例の一覧と同じ欄に出るので、どれか1つだけを開く。
export function versionSheetOf(
  shown: ShownScreen | null,
  examples: ExamplesSheetState,
  wide: boolean,
): VersionSheetState {
  const open = shown?.versionsOpen === true;
  const replying = shown !== null && shown.reply.reply !== null;
  if (open && ((replying && wide) || shown.row.item === null)) {
    shown.closeVersions();
  }
  const close = () => {
    shown?.closeVersions();
  };
  return {
    open,
    from: shown?.versionsFrom ?? null,
    show: (from) => {
      shown?.reply.setReply(null);
      examples.close();
      shown?.earlier.retry();
      shown?.openVersions(from);
    },
    close,
    pick: (pick) => {
      shown?.place.pickVersion(shown.place.tab, pick);
      if (!wide) {
        close();
      }
    },
  };
}
