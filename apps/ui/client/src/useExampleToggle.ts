import { useState } from "react";
import type { ScreenScope } from "../../../../shared/model/responses";
import {
  isExampleGone,
  isExampleLimit,
  useExampleWrites,
} from "./exampleWrites";
import { failureKind, logUnexpected } from "./failureKind";
import { useText } from "./text";
import { useFailMarks } from "./useFailMarks";
import {
  rowKey,
  type ListedRow,
  type useListedExamples,
} from "./useListedExamples";

export type Op = "remove" | "restore";

interface Where {
  sessionId: string;
  scope: ScreenScope;
  open: boolean;
}

function useToggleStatus(open: boolean) {
  const [error, setError] = useState("");
  const failed = useFailMarks<string, Op>();
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    setError("");
    failed.reset();
  }
  return { error, setError, failed };
}

export function useExampleToggle(
  { sessionId, scope, open }: Where,
  update: ReturnType<typeof useListedExamples>["update"],
) {
  const t = useText();
  const writes = useExampleWrites(sessionId, scope);
  const { error, setError, failed } = useToggleStatus(open);
  const fail = (e: unknown, key: string, op: Op) => {
    logUnexpected(e);
    if (op === "remove" && isExampleGone(e)) {
      update(key, { sending: false });
      return;
    }
    update(key, { removed: op === "restore", sending: false });
    if (failureKind(e) === "network") {
      failed.put(key, op);
    } else if (!isExampleLimit(e)) {
      setError(t(`examplesSheet.${op}Failed`));
    }
  };
  const toggle = async ({ example }: ListedRow, op: Op) => {
    const key = rowKey(example);
    setError("");
    failed.drop(key);
    update(key, { removed: op === "remove", sending: true });
    try {
      if (op === "remove") {
        await writes.remove.mutateAsync(example);
        update(key, { sending: false });
      } else {
        const back = await writes.restore.mutateAsync(example);
        update(key, { example: back, sending: false });
      }
    } catch (e) {
      fail(e, key, op);
    }
  };
  return { toggle, error, failed: failed.marks };
}
