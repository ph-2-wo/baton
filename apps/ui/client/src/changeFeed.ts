import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { PING, PONG } from "../../../../shared/changes";
import { openChanges, type ChangeEvents, type ChangeSocket } from "./api";
import { isHeld, subscribeHold } from "./hold";
import {
  liveState,
  POLL_TICK_MS,
  pollInterval,
  setLiveState,
} from "./liveState";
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

// 一定の間隔の確かめは、隠れているあいだ・止めているあいだ・書き込みか読み込みの途中は飛ばし、待たずに次の tick で確かめ直す。
// 書き込みを待たないのは、書き込みに時間切れが無く、返らないと確かめが止まったままになるため。
function poller(qc: QueryClient) {
  let last = Date.now();
  const tick = setInterval(() => {
    const busy =
      !visible() ||
      isHeld() ||
      qc.isMutating() > 0 ||
      qc.isFetching({ queryKey: [SCREEN_KEY] }) > 0;
    if (busy || Date.now() - last < pollInterval()) {
      return;
    }
    last = Date.now();
    void qc.refetchQueries({ queryKey: [SCREEN_KEY], type: "active" });
  }, POLL_TICK_MS);
  return () => {
    clearInterval(tick);
  };
}

// stopped が true を返すようになった後に届いた接続のイベントは捨てる。
// pong 以外の知らせは、知らない type でも、変わった合図として読む。
function feedEvents(
  refetch: Refetcher,
  ping: ReturnType<typeof pinger>,
  stopped: () => boolean,
): ChangeEvents {
  return {
    open: () => {
      if (stopped()) {
        return;
      }
      setLiveState({ connected: true });
      refetch.now();
    },
    message: (text) => {
      if (stopped()) {
        return;
      }
      if (text === PONG) {
        ping.pong();
        return;
      }
      refetch.soon();
    },
    close: () => {
      if (stopped()) {
        return;
      }
      ping.pong();
      setLiveState({ connected: false });
    },
  };
}

// 返す関数を呼ぶと、接続を切り、聞くのをやめる。
export function watchChanges(qc: QueryClient, sessionId: string): () => void {
  let stopped = false;
  const refetch = screenRefetcher(qc);
  const ping = pinger(() => socket);
  const socket = openChanges(
    sessionId,
    feedEvents(refetch, ping, () => stopped),
  );
  const stopListening = listenForRefetch(qc, refetch, ping.check);
  const stopPolling = poller(qc);
  return () => {
    stopped = true;
    socket.close();
    ping.stop();
    refetch.stop();
    stopListening();
    stopPolling();
    setLiveState({ connected: false, unseen: false });
  };
}

export function useChangeFeed(sessionId: string) {
  const qc = useQueryClient();
  useEffect(() => watchChanges(qc, sessionId), [qc, sessionId]);
}
