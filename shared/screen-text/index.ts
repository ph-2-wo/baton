import { createInstance } from "i18next";
import { ja } from "./ja";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: { translation: typeof ja };
    strictKeyChecks: true;
  }
}

export const LANG = "ja";

const resources = { [LANG]: { translation: ja } } as const;

// initAsync: false で初期化を同期にするのは、最初の描画から翻訳を引け、サーバーがリクエストを処理する handler の中でも await を要らなくするため。
// 呼び出し側が、翻訳を HTML に入れる前にエスケープするので、interpolation の escapeValue を false にする。
export function createScreenText() {
  return createInstance(
    {
      lng: LANG,
      fallbackLng: false,
      resources,
      initAsync: false,
      interpolation: { escapeValue: false },
    },
    (error) => {
      if (error) {
        throw error;
      }
    },
  );
}
