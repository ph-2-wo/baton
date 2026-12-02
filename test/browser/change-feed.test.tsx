// apps/ui/client/src/changeFeed.ts の watchChanges を、画面を描かずに、QueryClient と偽の openChanges で試す。
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { putChoice } from "../../apps/ui/client/src/api";
import { watchChanges } from "../../apps/ui/client/src/changeFeed";
import { liveState } from "../../apps/ui/client/src/liveState";
import { screenQuery } from "../../apps/ui/client/src/queries";
import { notifyChanged } from "./changes-fake";
import {
  fakeState,
  holdLoadReply,
  holdWrites,
  newServer,
} from "./gateway-fake";
import { action, HOME } from "./gateway-seed";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const query = screenQuery(HOME, "all");
let qc: QueryClient;
const stops: (() => void)[] = [];

const seqs = () => qc.getQueryData(query.queryKey)?.actions.map((a) => a.seq);
const watch = () => {
  const stop = watchChanges(qc, HOME);
  stops.push(stop);
  return stop;
};
const settleTimers = () => vi.advanceTimersByTimeAsync(0);
// 繋がったときの読み直しが終わるまで待つ。
const connected = async () => {
  watch();
  await settleTimers();
  await vi.waitFor(() => {
    expect(qc.isFetching()).toBe(0);
  });
};

beforeEach(async () => {
  vi.useFakeTimers();
  fakeState.server = newServer({ actions: [action(1)] });
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // 画面と同じく、observer の付いた active な query にする。
  stops.push(
    new QueryObserver(qc, query).subscribe(() => {
      // 中身は qc から読むので、ここでは何もしない。
    }),
  );
  await qc.query(query);
});

afterEach(() => {
  for (const stop of stops.splice(0)) {
    stop();
  }
  qc.clear();
  vi.useRealTimers();
});

describe("watchChanges", () => {
  it("前の接続の遅れて届いた close で、新しい接続を切れた扱いにしない", async () => {
    const first = watch();
    await settleTimers();
    first();
    watch();
    await settleTimers();
    expect(liveState().connected).toBe(true);
  });

  it("30 秒ごとの ping に、10 秒のうちに pong が無ければ繋ぎ直す", async () => {
    await connected();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(fakeState.server.changeOpens).toBe(1);
    fakeState.server.pongs = false;
    await vi.advanceTimersByTimeAsync(40_000);
    expect(fakeState.server.changeOpens).toBe(2);
  });

  it("続いた知らせは、250ms のあいだまとめて 1 回だけ読み直す", async () => {
    await connected();
    const before = fakeState.server.loads;
    fakeState.server.actions.push(action(2));
    for (let i = 0; i < 4; i++) {
      notifyChanged(fakeState.server);
      await vi.advanceTimersByTimeAsync(50);
    }
    await vi.advanceTimersByTimeAsync(250);
    expect(fakeState.server.loads).toBe(before + 1);
    expect(seqs()).toEqual([1, 2]);
  });

  it("書き込みの途中に来た知らせは、書き込みが終わってから読み直す", async () => {
    await connected();
    const release = holdWrites(fakeState.server, ["putChoice"]);
    const written = qc
      .getMutationCache()
      .build(qc, { mutationFn: () => putChoice(HOME, 1, "ok") })
      .execute(undefined);
    fakeState.server.actions.push(action(2));
    notifyChanged(fakeState.server);
    await vi.advanceTimersByTimeAsync(1000);
    expect(seqs()).toEqual([1]);
    release();
    await written;
    await vi.waitFor(() => {
      expect(seqs()).toEqual([1, 2]);
    });
  });

  it("一定の間隔の確かめは、書き込みの途中なら飛ばし、待たずに次の tick で確かめ直す", async () => {
    await connected();
    const before = fakeState.server.loads;
    const release = holdWrites(fakeState.server, ["putChoice"]);
    const written = qc
      .getMutationCache()
      .build(qc, { mutationFn: () => putChoice(HOME, 1, "ok") })
      .execute(undefined);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(fakeState.server.loads).toBe(before);
    release();
    await written;
    await vi.advanceTimersByTimeAsync(3000);
    expect(fakeState.server.loads).toBe(before + 1);
  });

  it("読み込みの途中に来た知らせは、その読み込みが終わってから、もう一度読む", async () => {
    await connected();
    const before = fakeState.server.loads;
    const release = holdLoadReply(fakeState.server, HOME);
    const reading = qc.refetchQueries({ queryKey: query.queryKey });
    await vi.waitFor(() => {
      expect(fakeState.server.loads).toBe(before + 1);
    });
    fakeState.server.actions.push(action(2));
    notifyChanged(fakeState.server);
    await vi.advanceTimersByTimeAsync(1000);
    expect(seqs()).toEqual([1]);
    release();
    await reading;
    await vi.waitFor(() => {
      expect(seqs()).toEqual([1, 2]);
    });
  });
});
