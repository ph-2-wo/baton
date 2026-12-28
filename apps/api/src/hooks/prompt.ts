import { PROMPT_LIMITS } from "../../../../shared/model/limits";
import type { TurnRequest } from "../../../../shared/model/requests";

// agent ごとの、人が打っていない入力の [始まり, 終わり]。
// claude-code の2組は Claude Code 2.1.358 の入力で確かめた。
// codex の組は Codex CLI のソース（codex-rs/history/src/heartbeat.rs）で確かめた。
// 人の発言を捨てると本文が戻らないので、始まりと終わりの両方が合う本文だけを当てる。
const NOT_TYPED: Record<string, [string, string][]> = {
  "claude-code": [
    ["<agent-message from=", "</agent-message>"],
    ["<task-notification>", "</task-notification>"],
  ],
  codex: [["<heartbeat>\n  <automation_id>", "</heartbeat>\n"]],
};

const notTyped = (agent: string | undefined, prompt: string) =>
  agent !== undefined &&
  Object.hasOwn(NOT_TYPED, agent) &&
  NOT_TYPED[agent]?.some(
    ([head, tail]) => prompt.startsWith(head) && prompt.endsWith(tail),
  ) === true;

export function storedPrompt(
  agent: string | undefined,
  prompt: unknown,
): Pick<TurnRequest, "prompt" | "prompt_omitted"> {
  if (typeof prompt !== "string" || prompt === "") {
    return {};
  }
  if (notTyped(agent, prompt)) {
    return { prompt_omitted: 1 };
  }
  return new TextEncoder().encode(prompt).length > PROMPT_LIMITS.bytes
    ? {}
    : { prompt };
}
