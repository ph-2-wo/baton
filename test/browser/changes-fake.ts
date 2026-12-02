// gateway-fake.ts の gatewayFake が、apps/ui/client/src/api.ts の openChanges をこれに差し替える。
import type * as Api from "../../apps/ui/client/src/api";
import { CHANGED_MESSAGE, PING, PONG } from "../../shared/changes";
import type { FakeServer } from "./gateway-fake";

// 本物の apps/api・apps/ui が書き込みの後に送る知らせを、繋がっている画面に送る。
export const notifyChanged = (server: FakeServer) => {
  if (server.changesDown) {
    return;
  }
  for (const on of server.changeScreens) {
    on.message(CHANGED_MESSAGE);
  }
};

// 画面の接続を切り、restoreChanges を呼ぶまで繋がらないようにする。
export const dropChanges = (server: FakeServer) => {
  server.changesDown = true;
  for (const on of server.changeScreens) {
    on.close();
  }
};

// partysocket が繋ぎ直したときと同じく、画面ごとに open を呼ぶ。
export const restoreChanges = (server: FakeServer) => {
  server.changesDown = false;
  for (const on of server.changeScreens) {
    on.open();
  }
};

export function fakeChanges(
  server: () => FakeServer,
): (sessionId: string, on: Api.ChangeEvents) => Api.ChangeSocket {
  return (_sessionId, on) => {
    const open = () => {
      queueMicrotask(() => {
        if (server().changesDown || !server().changeScreens.has(on)) {
          return;
        }
        server().changeOpens += 1;
        on.open();
      });
    };
    server().changeScreens.add(on);
    open();
    return {
      send: (text) => {
        if (text !== PING || server().changesDown || !server().pongs) {
          return;
        }
        queueMicrotask(() => {
          on.message(PONG);
        });
      },
      reconnect: () => {
        if (server().changesDown) {
          return;
        }
        on.close();
        open();
      },
      // partysocket の close と同じく、閉じ終えた後（次に作った接続が繋がった後）に close を出す。
      close: () => {
        server().changeScreens.delete(on);
        setTimeout(() => {
          on.close();
        }, 0);
      },
    };
  };
}
