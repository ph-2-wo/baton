import { QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Markdown } from "../../apps/ui/client/src/Markdown";
import { queryClient } from "../../apps/ui/client/src/queries";
import type { ItemRow, Row } from "../../apps/ui/client/src/rows";
import { ScreenHead } from "../../apps/ui/client/src/ScreenHead";
import "../../apps/ui/client/src/styles.css";

const head = (over: Partial<Omit<ItemRow, "item">> & { item?: object }) =>
  render(
    <QueryClientProvider client={queryClient}>
      <ScreenHead
        sessionId="cse_abcd"
        onExampleLimit={vi.fn<() => void>()}
        loaded={{
          data: { workspace: "r", agent: null, place: null, examples: [] },
          scope: "open",
          error: null,
          onDropGone: vi.fn<() => void>(),
          earlier: { versions: [], error: null, retry: vi.fn<() => void>() },
          row: {
            kind: "action",
            id: "action-12",
            label: "N12",
            forecast: null,
            q: "",
            a: "t",
            item: null,
            cards: {},
            ...over,
          } as unknown as Row,
        }}
      />
    </QueryClientProvider>,
  );

describe("上の枠の見込みと、比べる相手", () => {
  it("ok と要の見込みはアイコンで描き、読み上げは ok 高・要 低 の文字のまま", async () => {
    await head({ forecast: { kind: "levels", ok: "high", need: "low" } });
    await expect
      .element(page.getByRole("img", { name: "ok 高" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("img", { name: "要 低" }))
      .toBeVisible();
    await expect.element(page.getByText("ok 高")).not.toBeInTheDocument();
  });

  it("報告は印だけ、比べる相手は番号の文字と印を出す", async () => {
    await head({
      forecast: { kind: "report" },
      item: { seq: 12, chain: [1, 12], compared_with: 1 },
    });
    await expect.element(page.getByRole("img", { name: "報告" })).toBeVisible();
    await expect
      .element(page.getByRole("img", { name: "N1 と比べている" }))
      .toBeVisible();
    await expect.element(page.getByText("N1", { exact: true })).toBeVisible();
  });

  it("並びから外れた行の印は、縦横 44px の範囲で押せ、その範囲は隣の番号と見込みの印に重ならない", async () => {
    await head({
      gone: true,
      forecast: { kind: "levels", ok: "high", need: "low" },
    });
    const mark = page
      .getByRole("button", { name: "並びから外れたこの行を外す" })
      .element();
    const hit = (x: number, y: number) =>
      document.elementFromPoint(x, y)?.closest("button") === mark;
    const r = mark.getBoundingClientRect();
    const [cx, cy] = [r.x + r.width / 2, r.y + r.height / 2];
    expect([
      hit(cx - 21, cy),
      hit(cx + 21, cy),
      hit(cx, cy - 21),
      hit(cx, cy + 21),
    ]).toEqual([true, true, true, true]);
    for (const neighbor of [
      page.getByText("N12", { exact: true }),
      page.getByRole("img", { name: "ok 高" }),
    ]) {
      const n = neighbor.element().getBoundingClientRect();
      expect(hit(n.x + n.width / 2, n.y + n.height / 2)).toBe(false);
      expect(hit(n.right - 1, cy)).toBe(false);
      expect(hit(n.left + 1, cy)).toBe(false);
    }
  });
});

describe("コードのコピー", () => {
  it("押すと、ボタンの印が替わり、結果が読み上げの領域に出る", async () => {
    const write = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue();
    await render(<Markdown source={"```\nnpm test\n```"} />);
    await expect
      .element(page.getByRole("button", { name: "コピー", exact: true }))
      .toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "コピー" }));
    await expect
      .element(page.getByRole("status"))
      .toHaveTextContent("コピーした");
    expect(write).toHaveBeenCalledWith("npm test");
  });
});
