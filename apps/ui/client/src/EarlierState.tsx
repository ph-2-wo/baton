import { Spinner } from "./CardShell";
import { failureKind, GONE } from "./failureKind";
import { LANG, useText } from "./text";

// 前のバージョンを読めていないあいだ、中身の代わりに出す。
export function EarlierState({ error }: { error: Error | null }) {
  const t = useText();
  return error === null ? (
    <Spinner />
  ) : (
    <p className="err" lang={LANG}>
      {t(`cards.loadFailed.${failureKind(error, GONE.card)}`)}
    </p>
  );
}
