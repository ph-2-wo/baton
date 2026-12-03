import { Copy, CopyCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { FailMark } from "./FailMark";
import { useText } from "./text";

function fallbackCopy(text: string) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  area.setSelectionRange(0, text.length);
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- navigator.clipboard が使えない画面のための写し方で、代わりの API は無い。
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) {
    throw new Error("copy failed");
  }
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    fallbackCopy(text);
  }
}

type CopyState = "idle" | "done" | "failed";
export const COPY_LABEL = {
  idle: "markdown.copy",
  done: "markdown.copied",
  failed: "markdown.copyFailed",
} as const satisfies Record<CopyState, string>;

export function CopyIcon({ state }: { state: CopyState }) {
  const t = useText();
  if (state === "done") {
    return <CopyCheck strokeWidth={1.8} aria-hidden="true" />;
  }
  return (
    <>
      <Copy strokeWidth={1.8} aria-hidden="true" />
      {state === "failed" && <FailMark label={t(COPY_LABEL.failed)} badge />}
    </>
  );
}

export function useCopy() {
  const [state, setState] = useState<CopyState>("idle");
  useEffect(() => {
    if (state === "idle") {
      return;
    }
    const timer = setTimeout(() => {
      setState("idle");
    }, 1500);
    return () => {
      clearTimeout(timer);
    };
  }, [state]);
  const run = async (text: string) => {
    try {
      await copy(text);
      setState("done");
    } catch {
      setState("failed");
    }
  };
  return { state, run };
}
