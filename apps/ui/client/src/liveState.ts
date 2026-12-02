// unseen は、変化の知らせを受けたが、画面が隠れているか、書き込みかシートなどで読み直しを止めているあいだで、まだ読み直していないときに true。
export interface LiveState {
  connected: boolean;
  unseen: boolean;
}

// React の state にしないのは、connected が変わるたびに画面を描き直さないため。
// refetchInterval の関数は、TanStack Query が query の更新のたびに呼び直すので、次の読み直しから新しい値を読む。
let state: LiveState = { connected: false, unseen: false };

export const liveState = (): LiveState => state;

export function setLiveState(patch: Partial<LiveState>) {
  state = { ...state, ...patch };
}

// 値は契約でない。
const POLL_MS = { connected: 30_000, disconnected: 3000 };

// 画面が隠れているあいだは、TanStack Query が refetchInterval の読み直しをしない。
// refetchIntervalInBackground を false のままにしているため。
export const pollInterval = () =>
  state.connected ? POLL_MS.connected : POLL_MS.disconnected;
