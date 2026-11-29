// toBeVisible は、要素が本文（.cb）の scrollport の外にあっても通るので、本文と要素の getBoundingClientRect を比べる。
import type { Locator } from "vitest/browser";

export const paragraphs = (prefix: string, n: number) =>
  Array.from(
    { length: n },
    (_, i) => `${prefix}の${String(i + 1)}段目の文です。`,
  ).join("\n\n");

export const bodyOf = (el: Element) => {
  const body = el.closest<HTMLElement>(".cb");
  if (body === null) {
    throw new Error("カードの本文（.cb）の中に無い");
  }
  return body;
};

// scrollTop を直に書くのは、ユーザーが指で末尾までスクロールした後の状態を、前提として作るだけのため。
export function scrollBodyToEnd(inside: Locator) {
  const body = bodyOf(inside.element());
  body.scrollTop = body.scrollHeight;
}

// 座標の小数のずれを scrollport の外と数えないよう、1px までの差は許す。
const SLACK = 1;

export function controlled(button: Locator) {
  const id = button.element().getAttribute("aria-controls");
  const box = id === null ? null : document.getElementById(id);
  if (box === null) {
    throw new Error("開いた箱が無い");
  }
  return box;
}

export function spanInBody(el: Element) {
  const body = bodyOf(el).getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const inside = (y: number) =>
    y >= body.top - SLACK && y <= body.bottom + SLACK;
  return {
    topInside: inside(r.top),
    bottomInside: inside(r.bottom),
    topAtBodyTop: Math.abs(r.top - body.top) <= SLACK,
  };
}

export function pressedOf(inside: Locator) {
  const pressed = inside.element().closest(".xk");
  if (pressed === null) {
    throw new Error("押すと開く要素（.xk）の中に無い");
  }
  return pressed;
}
