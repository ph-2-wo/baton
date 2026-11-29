import { QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";
import { expect } from "vitest";
import type { Locator } from "vitest/browser";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import "../../apps/ui/client/src/styles.css";
import { IN_VIEW, oddOne, prog } from "./lane-helpers";
import { LaneHost } from "./LaneHost";

export const cardOf = (text: string) =>
  page.getByRole("article").filter({ hasText: text });

const cards = () => page.getByRole("article").elements();

export async function openCards(
  ready: Locator,
  props: ComponentProps<typeof LaneHost> = {},
  wrap: (children: ReactNode) => ReactNode = (children) => children,
) {
  await render(
    <QueryClientProvider client={queryClient}>
      {wrap(<LaneHost {...props} />)}
    </QueryClientProvider>,
  );
  await expect.element(ready).toBeInViewport(IN_VIEW);
}

// row と at は 0 から数え、n は prog(row) の aria-valuemax にする。
export async function goToCard(row: number, at: number, n: number) {
  const r = prog(row).element().getBoundingClientRect();
  await userEvent.click(prog(row), {
    position: { x: (r.width * (at + 0.5)) / n, y: r.height / 2 },
  });
}

export const pastCardAt = () =>
  oddOne(cards().map((el) => getComputedStyle(el).backgroundColor));
