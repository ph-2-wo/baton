import { S, setup } from "./helpers";
import { hookClient } from "./hook-client";
import { client } from "./mcp-client";

export const REPLIES = ["decisions", "comments", "messages"];

// time は HH:MM で、その時刻に write の書き込みをする。
export function timelineSession() {
  const t = setup();
  const { call } = client(t, S);
  const hook = hookClient(t);
  const writeAt = <T>(time: string, write: () => Promise<T>): Promise<T> => {
    t.clock.now = `2026-10-07T${time}:00.000Z`;
    return write();
  };
  const say = (time: string, prompt?: string) =>
    writeAt(time, () =>
      hook.prompt(undefined, { agent: "claude-code", prompt }),
    );
  const act = (time: string, name: string, input: unknown) =>
    writeAt(time, () => call(name, input));
  const press = (time: string, seq: number, key: string | null) =>
    writeAt(time, () => t.choose(seq, key));
  const comment = (time: string, seq: number, text: string, cardId?: number) =>
    writeAt(time, () =>
      t.ui("POST", `/sessions/${S}/actions/${seq}/comments`, {
        text,
        ...(cardId === undefined ? {} : { card_id: cardId }),
      }),
    );
  const list = async (includeDecided: boolean, fields: string[]) =>
    (await call("item_list", { include_decided: includeDecided, fields })).text;
  return { t, call, hook, writeAt, say, act, press, comment, list };
}

export const joined = (...lines: string[]) => `${lines.join("\n")}\n`;
