import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render, cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import { SessionPage } from "../../apps/ui/client/src/SessionPage";
import "../../apps/ui/client/src/styles.css";
import { fakeState, newServer } from "./gateway-fake";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

beforeEach(() => {
  fakeState.server = newServer();
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

const open = (sessionId: string) =>
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider
        router={createMemoryRouter(
          [{ path: "/sessions/:sessionId", element: <SessionPage /> }],
          { initialEntries: [`/sessions/${sessionId}`] },
        )}
      />
    </QueryClientProvider>,
  );

describe("画面の読み込みの失敗", () => {
  it("無いセッションを開くと、「このセッションの記録はありません」と出す", async () => {
    await open("nowhere");
    await expect
      .element(page.getByText("このセッションの記録はありません"), {
        timeout: 5000,
      })
      .toBeVisible();
  });

  it("通信の失敗（5xx）なら、通信を確かめて、もう一度開くよう促す文を出す", async () => {
    fakeState.server.failing.add("loadScreen");
    await open("s1");
    await expect
      .element(page.getByText("読み込めませんでした。もう一度開いてください"), {
        timeout: 5000,
      })
      .toBeVisible();
  });

  it("fetch そのものの失敗（NetworkError）でも、もう一度開くよう促す文を出す", async () => {
    fakeState.server.networkDown.add("loadScreen");
    await open("s1");
    await expect
      .element(page.getByText("読み込めませんでした。もう一度開いてください"), {
        timeout: 5000,
      })
      .toBeVisible();
  });

  it("原因が分からない類（404 でも session_not_found でない種類）なら、短い文を出す", async () => {
    fakeState.server.failingWith.set("loadScreen", {
      status: 404,
      code: "route_not_found",
    });
    await open("s1");
    await expect
      .element(page.getByText("読み込めませんでした", { exact: true }), {
        timeout: 5000,
      })
      .toBeVisible();
  });
});
