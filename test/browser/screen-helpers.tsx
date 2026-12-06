import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect } from "vitest";
import { page, type Locator } from "vitest/browser";
import { render } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { SessionPage } from "../../apps/ui/client/src/SessionPage";
import "../../apps/ui/client/src/styles.css";
import { bodyOf } from "./gateway-seed";

export const moreButton = () => page.getByRole("button", { name: "見る範囲" });

export async function openScreen(
  url: string,
  before: string[] = [],
  ready: Locator = moreButton(),
) {
  const router = createMemoryRouter(
    [{ path: "/sessions/:sessionId", element: <SessionPage /> }],
    { initialEntries: [...before, url] },
  );
  // styles.css の #root は、画面の高さを .lane などに渡す。
  // 本物の index.html と同じく、最初の render の前から #root にする。
  // render の後に付けると、そのときまでに描いた行が、高さの決まらない #root の中で測られる。
  const container = document.createElement("div");
  container.id = "root";
  document.body.append(container);
  await render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
    { container },
  );
  await expect.element(ready).toBeEnabled();
  // ready は ScreenSource の kind が loaded になる前から押せることがあるので、aria-busy が true の要素が無くなるまで待つ。
  await expect
    .poll(() => document.querySelector("[aria-busy=true]"))
    .toBeNull();
  return router;
}

// getByText は、見えないタブの中でも、DOM にある bodyOf(kind, seq) に当たる。
export const shown = (kind: "action" | "request", seq: number) =>
  page.getByText(bodyOf(kind, seq), { exact: true });

// getByRole は、見えないタブの中の slider には当たらない。
export const rail = () =>
  page.getByRole("slider", { name: "アクションと依頼" });

export const goneMark = () =>
  page.getByRole("button", { name: "並びから外れたこの行を外す" });

// ブラウザのタブが裏に回る・前面に戻る操作は userEvent に無いので、document.visibilityState を差し替えて visibilitychange を出す。
// visibilitychange は document で起き、window へ伝わる。
const setVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
};

export const leavePage = () => {
  setVisibility("hidden");
};

export const showPage = () => {
  setVisibility("visible");
};

export const returnToPage = () => {
  setVisibility("hidden");
  setVisibility("visible");
};
