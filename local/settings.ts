import { resolve } from "node:path";

// local/host-origin-guard.ts の Host ヘッダーの検査が HOST の値を前提にするので、HOST は設定で変えられるようにしない。
export const HOST = "127.0.0.1";

export interface Settings {
  // データベースのファイル・画像・鍵のファイルを置くディレクトリ（絶対パス）。
  dataDir: string;
  apiPort: number;
  uiPort: number;
  uploadPort: number;
}

export type Env = Readonly<Record<string, string | undefined>>;

const INTEGER = /^\d+$/u;

function portOf(env: Env, name: string, fallback: number): number {
  const text = env[name];
  if (text === undefined || text === "") {
    return fallback;
  }
  const port = Number(text);
  if (!INTEGER.test(text) || port < 1 || port > 65_535) {
    throw new Error(`${name} must be an integer from 1 to 65535`);
  }
  return port;
}

export function readSettings(env: Env, defaultDataDir: string): Settings {
  const dir = env.NEXT_ACTION_DATA_DIR;
  const apiPort = portOf(env, "NEXT_ACTION_API_PORT", 8787);
  const uiPort = portOf(env, "NEXT_ACTION_UI_PORT", 8788);
  const uploadPort = portOf(env, "NEXT_ACTION_UPLOAD_PORT", 8789);
  const ports = [apiPort, uiPort, uploadPort];
  if (new Set(ports).size !== ports.length) {
    throw new Error("the three ports must be different from each other");
  }
  return {
    dataDir: resolve(dir === undefined || dir === "" ? defaultDataDir : dir),
    apiPort,
    uiPort,
    uploadPort,
  };
}
