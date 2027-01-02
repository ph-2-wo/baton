import { useState } from "react";
import type { Choice, RequestChoice } from "../../../../shared/model/actions";
import type { ScreenScope } from "../../../../shared/model/responses";
import { useChoice, useDone } from "./queries";
import type { ItemRow } from "./rows";

export const DONE_KEY = "(done-button)";

// key は、選択肢の key で、選択肢を外すときと、選択肢の無い依頼では null。
interface Sending {
  key: string | null;
  done: boolean;
}

export interface Answer {
  sending: Sending | null;
  // 送れなかった選択肢の key か DONE_KEY。
  failedKey: string | null;
  // pressedKey は、送れなかったときに failedKey にする値。
  choose: (choice: Choice | null, pressedKey: string) => void;
  markDone: (
    v: { done: boolean; choice?: RequestChoice },
    pressedKey: string,
  ) => void;
}

// mutation の variables で出すのは、mutation の前に始まった refetch が古い current を返しうるため。
function sendingOf(
  choice: ReturnType<typeof useChoice>,
  done: ReturnType<typeof useDone>,
): Sending | null {
  if (choice.isPending) {
    const pressed = choice.variables;
    return { key: pressed?.key ?? null, done: pressed !== null };
  }
  if (done.isPending) {
    const { variables } = done;
    return { key: variables.choice?.key ?? null, done: variables.done };
  }
  return null;
}

// row は、選んだバージョンでなく、今のバージョンの行にする。
export function useAnswer(
  sessionId: string,
  scope: ScreenScope,
  { item: { seq } }: ItemRow,
): Answer {
  const choice = useChoice(sessionId, scope, seq);
  const done = useDone(sessionId, scope, seq);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const sending = sendingOf(choice, done);
  // 送っているあいだに押しても送らないのは、2つの書き込みが前後して、画面と保存した値が食い違わないため。
  const send = (write: (onError: () => void) => void, pressedKey: string) => {
    if (sending !== null) {
      return;
    }
    setFailedKey(null);
    write(() => {
      setFailedKey(pressedKey);
    });
  };
  return {
    sending,
    failedKey,
    choose: (v, pressedKey) => {
      send((onError) => {
        choice.mutate(v, { onError });
      }, pressedKey);
    },
    markDone: (v, pressedKey) => {
      send((onError) => {
        done.mutate(v, { onError });
      }, pressedKey);
    },
  };
}
