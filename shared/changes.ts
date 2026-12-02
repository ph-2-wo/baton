import type { Context } from "hono";

// changed は、送れなかったときも投げない。
// 呼び出し側は、書き込みの応答を返す前に、changed の Promise を待つ。
export interface ChangeNotifier {
  changed(): Promise<void>;
}

// connect は、WebSocket の接続要求に応える Response を返す。
export interface ChangeFeed extends ChangeNotifier {
  connect(c: Context, sessionId: string): Promise<Response>;
}

export const CHANGED_MESSAGE = JSON.stringify({ type: "changed" });

// PING・PONG を JSON にしないのは、接続を休ませたまま自動で応える実装が、決まった文字列の組にしか応えないことがあるため。
export const PING = "ping";
export const PONG = "pong";
