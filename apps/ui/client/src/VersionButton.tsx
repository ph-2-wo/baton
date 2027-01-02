import { History } from "lucide-react";
import { LANG, useText } from "./text";

// stop は、VersionSheet を開いたスライドの data-key。
export interface OpenedFrom {
  rowId: string;
  stop: string;
  title: string;
}

// null は、前に開いたスライドのまま開くことを表す。
export type VersionsOpener = (from: OpenedFrom | null) => void;

export function VersionButton({
  past,
  onOpen,
}: {
  past: boolean;
  onOpen: () => void;
}) {
  const t = useText();
  return (
    <button
      type="button"
      className="ccbtn lbtn"
      lang={LANG}
      aria-label={t("versions.label")}
      aria-pressed={past}
      onClick={onOpen}
    >
      <History strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}
