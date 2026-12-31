export type AppOpenWay = "web" | "desktop";

const CHOICE_KEY = "baton.claude-open";

// localStorage は、プライベートブラウズや、サイトのデータを拒む設定で、読み書きが例外を投げる。
export function savedAppOpenWay(): AppOpenWay {
  try {
    return localStorage.getItem(CHOICE_KEY) === "desktop" ? "desktop" : "web";
  } catch {
    return "web";
  }
}

export function saveAppOpenWay(way: AppOpenWay) {
  try {
    localStorage.setItem(CHOICE_KEY, way);
  } catch {
    // 保存できなくても、開いている画面の中では選んだ開き方を使う。
  }
}
