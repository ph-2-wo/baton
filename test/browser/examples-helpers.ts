import { expect, vi } from "vitest";
import { page } from "vitest/browser";
import { EXAMPLE_LIMITS } from "../../shared/model/limits";
import type { ScreenExample } from "../../shared/model/responses";
import { queryClient } from "../../apps/ui/client/src/queries";
import { newServer } from "./gateway-fake";
import { action, request, sessionRow } from "./gateway-seed";

export const OTHER = "cse_0002abcd";

export const example = (
  id: number,
  kind: ScreenExample["kind"],
  seq: number,
  session = "s1",
): ScreenExample => ({
  id,
  kind,
  session_id: session,
  workspace: session === "s1" ? "o/r" : "x/y",
  seq,
  title: `${kind === "action" ? "Action" : "Request"} ${seq}`,
});

export const star = (name: "良い例にする" | "良い例から外す") =>
  page.getByRole("button", { name, exact: true });
export const fullExamples = () =>
  Array.from({ length: EXAMPLE_LIMITS.marked }, (_, i) =>
    example(i + 1, "action", i + 101, OTHER),
  );
export const count = (text: string) => page.getByText(text, { exact: true });
export const writesDone = () =>
  vi.waitFor(() => {
    expect(queryClient.isMutating()).toBe(0);
  });

export const examplesServer = () =>
  newServer({
    actions: [action(1), action(2)],
    requests: [request(3)],
    elsewhere: { [OTHER]: { actions: [action(20), action(21)], requests: [] } },
    sessions: [sessionRow("s1"), sessionRow(OTHER)],
  });
