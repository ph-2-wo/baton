// unseen は、変化の知らせを受けたが、画面が隠れているか、書き込みかシートなどで読み直しを止めているあいだで、まだ読み直していないときに true。
export interface LiveState {
  connected: boolean;
  unseen: boolean;
}

// React の state にしないのは、connected が変わるたびに画面を描き直さないため。
let state: LiveState = { connected: false, unseen: false };

export const liveState = (): LiveState => state;

export function setLiveState(patch: Partial<LiveState>) {
  state = { ...state, ...patch };
}

// 値は契約でない。
const POLL_MS = { connected: 30_000, disconnected: 3000 };

// 確かめの間隔のうち短い方で tick を刻み、切れたときに、次の確かめを長い方の間隔まで待たせない。
export const POLL_TICK_MS = POLL_MS.disconnected;

export const pollInterval = () =>
  state.connected ? POLL_MS.connected : POLL_MS.disconnected;
