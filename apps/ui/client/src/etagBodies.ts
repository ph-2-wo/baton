// TanStack Query の data でなくレスポンスの本文を持つのは、304 のときに、楽観的更新で書き換えた data を返さないため。
// Fetch の仕様は、If-None-Match を呼び出し側が付けた要求の 304 を、JavaScript にそのまま渡す。
const lastBodies = new Map<string, { etag: string; text: string }>();

const MAX_BODIES = 20;

export const lastBody = (url: string) => lastBodies.get(url);

export function rememberBody(
  url: string,
  body: { etag: string; text: string },
) {
  lastBodies.delete(url);
  lastBodies.set(url, body);
  for (const old of lastBodies.keys()) {
    if (lastBodies.size <= MAX_BODIES) {
      break;
    }
    lastBodies.delete(old);
  }
}

// テストだけが呼ぶ関数。
export const forgetBodies = () => {
  lastBodies.clear();
};
