import { EXAMPLE_LIMITS } from "../../shared/model/limits";
import type { ErrorCode } from "../../shared/model/requests";
import type { ScreenExample } from "../../shared/model/responses";
import type * as Api from "../../apps/ui/client/src/api";
import type { Answer, FakeServer } from "./gateway-fake";
import { HOME, screenSession } from "./gateway-seed";

export function fakeExamples(
  server: () => FakeServer,
  original: typeof Api,
  answer: Answer,
): Pick<typeof Api, "postExample" | "deleteExample" | "restoreExample"> {
  const found = <T>(target: T | undefined, what: string, code: ErrorCode) => {
    if (target === undefined) {
      throw new original.SendError(404, `${what} not found`, code);
    }
    return target;
  };
  const add = (x: ScreenExample): ScreenExample => {
    const live = server().examples.find(
      (e) =>
        e.session_id === x.session_id && e.kind === x.kind && e.seq === x.seq,
    );
    if (live !== undefined) {
      return live;
    }
    if (server().examples.length >= EXAMPLE_LIMITS.marked) {
      throw new original.SendError(
        409,
        `at most ${EXAMPLE_LIMITS.marked} examples; remove one first`,
        "too_many_examples",
      );
    }
    const saved = { ...x, id: server().nextExampleId++ };
    server().examples.push(saved);
    return saved;
  };
  return {
    postExample: (sessionId, kind, seq) =>
      answer("postExample", () => {
        const own =
          sessionId === HOME ? server() : server().elsewhere[sessionId];
        const item = found(
          kind === "action"
            ? own?.actions.find((a) => a.chain.includes(seq))
            : own?.requests.find((q) => q.chain.includes(seq)),
          `${kind} ${seq}`,
          kind === "action" ? "action_not_found" : "user_request_not_found",
        );
        return add({
          id: 0,
          kind: "type" in item ? item.type : "action",
          session_id: sessionId,
          workspace: screenSession.workspace,
          seq,
          title: item.title,
        });
      }),
    deleteExample: (_sessionId, id) =>
      answer("deleteExample", () => {
        const target = found(
          server().examples.find((x) => x.id === id),
          `example ${id}`,
          "example_not_found",
        );
        server().examples = server().examples.filter((x) => x.id !== id);
        server().removedExamples.push(target);
        return { removed_at: new Date().toISOString() };
      }),
    restoreExample: (_sessionId, id) =>
      answer("restoreExample", () =>
        add(
          found(
            [...server().examples, ...server().removedExamples].find(
              (x) => x.id === id,
            ),
            `example ${id}`,
            "example_not_found",
          ),
        ),
      ),
  };
}
