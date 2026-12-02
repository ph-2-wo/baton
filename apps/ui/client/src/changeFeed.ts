import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { PING, PONG } from "../../../../shared/changes";
import { openChanges, type ChangeSocket } from "./api";
import { isHeld, subscribeHold } from "./hold";
import { liveState, setLiveState } from "./liveState";
import { SCREEN_KEY } from "./queries";

const PING_EVERY_MS = 30_000;
const PONG_WITHIN_MS = 10_000;
const BATCH_MS = 250;

const visible = () => document.visibilityState === "visible";

// 書き込みの途中に読み直すと、楽観的更新の前の中身が返りうるので、書き込みが終わるまで待つ。
// 走っている読み込みは、知らせの前に読んだかもしれないので、取り消さずに終わるのを待ち、その後でもう一度読む。
function screenRefetcher(qc: QueryClient) {
  let batch: ReturnType<typeof setTimeout> | undefined;
  let waiting: "writes" | "fetch" | null = null;
  const fetching = () => qc.isFetching({ queryKey: [SCREEN_KEY] }) > 0;
  const now = () => {
    clearTimeout(batch);
    batch = undefined;
    waiting = null;
    if (!visible() || isHeld()) {
      setLiveState({ unseen: true });
      return;
    }
    if (qc.isMutating() > 0 || fetching()) {
      waiting = qc.isMutating() > 0 ? "writes" : "fetch";
      setLiveState({ unseen: true });
      return;
    }
    setLiveState({ unseen: false });
    void qc.invalidateQueries({ queryKey: [SCREEN_KEY] });
  };
  return {
    now,
    soon: () => {
      batch ??= setTimeout(now, BATCH_MS);
    },
    // 書き込みか読み込みが終わったかもしれないときに呼ぶ。
    settled: () => {
      const busy = waiting === "writes" ? qc.isMutating() > 0 : fetching();
      if (waiting !== null && !busy) {
        now();
      }
    },
    stop: () => {
      clearTimeout(batch);
    },
  };
}

type Refetcher = ReturnType<typeof screenRefetcher>;

// 返す関数を呼ぶと、聞くのをやめる。
function listenForRefetch(
  qc: QueryClient,
  refetch: Refetcher,
  check: () => void,
): () => void {
  const onVisible = () => {
    if (!visible()) {
      return;
    }
    check();
    if (liveState().unseen) {
      refetch.now();
    }
  };
  const stops = [
    qc.getMutationCache().subscribe(refetch.settled),
    qc.getQueryCache().subscribe(refetch.settled),
    subscribeHold(() => {
      if (!isHeld() && liveState().unseen) {
        refetch.now();
      }
    }),
  ];
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", check);
  return () => {
    for (const s of stops) {
      s();
    }
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", check);
  };
}

// 片側だけ切れた接続（スリープから戻ったときなど）は close が来ないので、pong が来なければ繋ぎ直す。
function pinger(socket: () => ChangeSocket) {
  let wait: ReturnType<typeof setTimeout> | undefined;
  const pong = () => {
    clearTimeout(wait);
    wait = undefined;
  };
  const check = () => {
    if (!liveState().connected) {
      socket().reconnect();
      return;
    }
    if (wait !== undefined) {
      return;
    }
    socket().send(PING);
    wait = setTimeout(() => {
      wait = undefined;
      socket().reconnect();
    }, PONG_WITHIN_MS);
  };
  const every = setInterval(() => {
    if (liveState().connected) {
      check();
    }
  }, PING_EVERY_MS);
  return {
    check,
    pong,
    stop: () => {
      pong();
      clearInterval(every);
    },
  };
}

// 返す関数を呼ぶと、接続を切り、聞くのをやめる。
// pong 以外の知らせは、知らない type でも、変わった合図として読む。
function watchChanges(qc: QueryClient, sessionId: string): () => void {
  const refetch = screenRefetcher(qc);
  const ping = pinger(() => socket);
  const socket = openChanges(sessionId, {
    open: () => {
      setLiveState({ connected: true });
      refetch.now();
    },
    message: (text) => {
      if (text === PONG) {
        ping.pong();
        return;
      }
      refetch.soon();
    },
    // 切れたときに読み直すのは、refetchInterval に、繋がっていないあいだの短い間隔を、次の読み直しを待たずに読ませるため。
    close: () => {
      ping.pong();
      if (!liveState().connected) {
        return;
      }
      setLiveState({ connected: false });
      refetch.now();
    },
  });
  const stopListening = listenForRefetch(qc, refetch, ping.check);
  return () => {
    socket.close();
    ping.stop();
    refetch.stop();
    stopListening();
    setLiveState({ connected: false, unseen: false });
  };
}

export function useChangeFeed(sessionId: string) {
  const qc = useQueryClient();
  useEffect(() => watchChanges(qc, sessionId), [qc, sessionId]);
}
