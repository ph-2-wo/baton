import { z } from "zod";

// hook の呼び出しの params._meta から、呼び出したスレッドの id を読む schema。
// Codex CLI はサブエージェントへの指示でも、親の session_id で UserPromptSubmit の hook を呼ぶことがある。
// hook の input では親と見分けられず、_meta.threadId だけがサブエージェントの id になる（0.180.0 で確かめた）。
const CALLING_THREADS: Record<string, z.ZodType<string>> = {
  codex: z.object({ threadId: z.string() }).transform((m) => m.threadId),
};

export function isSubagent(
  agent: string | undefined,
  meta: unknown,
  sessionId: string,
): boolean {
  if (agent === undefined || !Object.hasOwn(CALLING_THREADS, agent)) {
    return false;
  }
  const thread = CALLING_THREADS[agent]?.safeParse(meta);
  return thread?.success === true && thread.data !== sessionId;
}
