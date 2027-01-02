import { Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  ScreenExample,
  ScreenScope,
} from "../../../../shared/model/responses";
import type { ItemKind } from "./api";
import {
  isExampleGone,
  isExampleLimit,
  useExampleWrites,
} from "./exampleWrites";
import { FailMark } from "./FailMark";
import { failureKind, GONE, logUnexpected } from "./failureKind";
import { isHeldExcept } from "./hold";
import { LANG, useText } from "./text";

export const exampleItemKind = (x: ScreenExample): ItemKind =>
  x.kind === "action" ? "action" : "request";

type Op = "mark" | "unmark";

interface Target {
  sessionId: string;
  scope: ScreenScope;
  kind: ItemKind;
  seq: number;
  chain: readonly number[];
  examples: readonly ScreenExample[];
  onLimit: () => void;
}

function useMounted() {
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  return mountedRef;
}

function useStar({
  sessionId,
  scope,
  kind,
  seq,
  chain,
  examples,
  onLimit,
}: Target) {
  const t = useText();
  const writes = useExampleWrites(sessionId, scope);
  const [failed, setFailed] = useState<Op | null>(null);
  const [error, setError] = useState("");
  const mountedRef = useMounted();
  const marked = examples.filter(
    (x) =>
      x.session_id === sessionId &&
      exampleItemKind(x) === kind &&
      chain.includes(x.seq),
  );
  const on = marked.length > 0 || writes.mark.isPending;
  const fail = (e: unknown, op: Op) => {
    logUnexpected(e);
    if (op === "unmark" && isExampleGone(e)) {
      return;
    }
    if (isExampleLimit(e)) {
      // isHeldExcept を見るのは、送っている間に開いたコメントのシートを onLimit が閉じ、書きかけを消さないため。
      if (isHeldExcept("examples")) {
        setFailed(op);
      } else if (mountedRef.current) {
        onLimit();
      }
    } else if (failureKind(e) === "network") {
      setFailed(op);
    } else {
      const gone = failureKind(e, GONE.card) === "gone";
      setError(t(gone ? "exampleStar.gone" : `exampleStar.${op}Failed`));
    }
  };
  const press = async () => {
    const op: Op = on ? "unmark" : "mark";
    setFailed(null);
    setError("");
    try {
      if (marked.length === 0) {
        await writes.mark.mutateAsync({ kind, seq });
      }
      for (const x of marked) {
        await writes.remove.mutateAsync(x);
      }
    } catch (e) {
      fail(e, op);
    }
  };
  return {
    on,
    busy: writes.mark.isPending || writes.remove.isPending,
    failed,
    error,
    press,
  };
}

export function ExampleStar(props: Target) {
  const t = useText();
  const { on, busy, failed, error, press } = useStar(props);
  const name = t(on ? "exampleStar.unmark" : "exampleStar.mark");
  return (
    <>
      <span className="xerr" lang={LANG} hidden={!error}>
        {error}
      </span>
      <button
        type="button"
        className={on ? "xstar on" : "xstar"}
        lang={LANG}
        aria-label={failed ? t("exampleStar.withFailure", { name }) : name}
        aria-pressed={on}
        disabled={busy}
        onClick={() => {
          void press();
        }}
      >
        <Star strokeWidth={1.8} aria-hidden="true" />
        {failed && (
          <FailMark badge label={t(`exampleStar.${failed}FailedMark`)} />
        )}
      </button>
    </>
  );
}
