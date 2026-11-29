import { QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { expect } from "vitest";
import type { Locator } from "vitest/browser";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import "../../apps/ui/client/src/styles.css";
import { type FakeServer, newServer } from "./gateway-fake";
import { action, bodyOfCard, cardsOf } from "./gateway-seed";
import { LaneHost } from "./LaneHost";

export const threeRows = (): FakeServer =>
  newServer({
    actions: [1, 2, 3].map((seq) =>
      action(seq, { cards: cardsOf("action", seq, 3) }),
    ),
  });

export const rowBody = (seq: number, n = 1) =>
  page.getByText(bodyOfCard("action", seq, n), { exact: true });

export const rail = () =>
  page.getByRole("slider", { name: "アクションと依頼" });
export const prog = (row: number) =>
  page.getByRole("slider", { name: "カード" }).nth(row);

// IN_VIEW の ratio を 0.5 にするのは、toBeInViewport を ratio なしで使うと、端だけが viewport に入った次のカードでも通るため。
export const IN_VIEW = { ratio: 0.5 };

export async function openLane(
  props: ComponentProps<typeof LaneHost> = {},
  ready?: Locator,
) {
  await render(
    <QueryClientProvider client={queryClient}>
      <LaneHost {...props} />
    </QueryClientProvider>,
  );
  if (props.hiddenAtFirst === true) {
    await expect
      .element(page.getByRole("button", { name: "列を見せる" }))
      .toBeVisible();
  } else {
    await expect
      .element(ready ?? rowBody((props.start ?? 0) + 1))
      .toBeInViewport(IN_VIEW);
  }
}

export async function expectOnRow(seq: number, n = 1) {
  await expect
    .element(rail())
    .toHaveAttribute("aria-valuetext", `N${seq} Action ${seq}`);
  await expect.element(rowBody(seq, n)).toBeInViewport(IN_VIEW);
  for (const other of [1, 2, 3].filter((s) => s !== seq)) {
    await expect.element(rowBody(other)).not.toBeInViewport();
  }
}

// at は 1 から数える。
export async function expectOnCard(row: number, at: number) {
  await expect.element(prog(row)).toHaveAttribute("aria-valuenow", String(at));
  if (at <= 3) {
    await expect.element(rowBody(row + 1, at)).toBeInViewport(IN_VIEW);
  }
}

export async function pressOnRail(key: string) {
  rail().element().focus();
  await userEvent.keyboard(key);
}
export async function pressOnProg(row: number, key: string) {
  prog(row).element().focus();
  await userEvent.keyboard(key);
}

// Deck.tsx の guardHold・followTombFocus・select の listener は、api の次の render で付き、DOM には出ない。
// prog(row) の aria-valuenow は、同じ effect の select の listener でしか変わらないので、変われば3つとも付いている。
// prog(row) の aria-valuenow が 1 で、aria-valuemax が n のときに使う。
export async function deckIsReady(row = 0, n = 4) {
  const stopAt = (k: number) => {
    const r = prog(row).element().getBoundingClientRect();
    return { x: (r.width * (k + 0.5)) / n, y: r.height / 2 };
  };
  await userEvent.click(prog(row), { position: stopAt(1) });
  await expect.element(prog(row)).toHaveAttribute("aria-valuenow", "2");
  await userEvent.click(prog(row), { position: stopAt(0) });
  await expect.element(prog(row)).toHaveAttribute("aria-valuenow", "1");
}

export function oddOne(values: string[]): number {
  const odd = values.filter((v) => values.filter((w) => w === v).length === 1);
  const [only] = odd;
  if (odd.length !== 1 || values.length <= 2 || only === undefined) {
    return -1;
  }
  const rest = values.filter((v) => v !== only);
  return rest.every((v) => v === rest[0]) ? values.indexOf(only) : -1;
}
