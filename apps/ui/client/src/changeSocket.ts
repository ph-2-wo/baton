// テストは、api.ts の openChanges を差し替えるので、ここを直に import しない。
import ReconnectingWebSocket from "partysocket/ws";

export interface ChangeSocket {
  send(text: string): void;
  // 繋がっていてもいなくても、今の接続を切って、すぐに繋ぎ直す。
  reconnect(): void;
  // 切って、繋ぎ直さない。
  close(): void;
}

export interface ChangeEvents {
  open(): void;
  message(text: string): void;
  close(): void;
}

// path は、この画面と同じ origin の path。
// 切れたあとは、close を呼ぶまで、partysocket が間を空けて繋ぎ直し、繋がるたびに on.open を呼ぶ。
export function openSocket(path: string, on: ChangeEvents): ChangeSocket {
  const url = new URL(path, location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  // maxEnqueuedMessages を 0 にして、切れている間の send を、繋がった後に送らずに捨てる。
  const ws = new ReconnectingWebSocket(url.href, [], {
    maxEnqueuedMessages: 0,
  });
  ws.addEventListener("open", () => {
    on.open();
  });
  ws.addEventListener("message", (e) => {
    on.message(typeof e.data === "string" ? e.data : "");
  });
  ws.addEventListener("close", () => {
    on.close();
  });
  return {
    send: (text) => {
      ws.send(text);
    },
    reconnect: () => {
      ws.reconnect();
    },
    close: () => {
      ws.close();
    },
  };
}
