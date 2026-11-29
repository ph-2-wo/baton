import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { SessionPage } from "../../apps/ui/client/src/SessionPage";
import "../../apps/ui/client/src/styles.css";
import { bodyOf } from "./gateway-seed";

export const moreButton = () => page.getByRole("button", { name: "見る範囲" });

export async function openScreen(url: string, before: string[] = []) {
  const router = createMemoryRouter(
    [{ path: "/sessions/:sessionId", element: <SessionPage /> }],
    { initialEntries: [...before, url] },
  );
  await render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await expect.element(moreButton()).toBeEnabled();
  return router;
}

// getByText は、見えないタブの中でも、DOM にある bodyOf(kind, seq) に当たる。
export const shown = (kind: "action" | "request", seq: number) =>
  page.getByText(bodyOf(kind, seq), { exact: true });

// getByRole は、見えないタブの中の slider には当たらない。
export const rail = () =>
  page.getByRole("slider", { name: "アクションと依頼" });

// ブラウザのタブが前面に戻ったときの visibilitychange を出す関数は userEvent に無いので、dispatchEvent で出す。
export const returnToPage = () =>
  window.dispatchEvent(new Event("visibilitychange"));
