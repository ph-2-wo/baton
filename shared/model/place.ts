// place の値の一覧は閉じないので、cloud 以外の値をユーザーの PC とみなさず、PC を指す値だけを並べる。
const USER_COMPUTER_PLACES = new Set(["local"]);

export const runsOnUserComputer = (
  place: string | null,
  serverOnUserComputer: boolean,
) =>
  serverOnUserComputer || (place !== null && USER_COMPUTER_PLACES.has(place));
