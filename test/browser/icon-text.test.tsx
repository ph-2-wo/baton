import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Markdown } from "../../apps/ui/client/src/Markdown";
import type { Row } from "../../apps/ui/client/src/rows";
import { ScreenHead } from "../../apps/ui/client/src/ScreenHead";
import "../../apps/ui/client/src/styles.css";

const head = (over: Partial<Extract<Row, { kind: "action" }>>) =>
  render(
    <ScreenHead
      session={{ workspace: "r", agent: null, place: null }}
      sessionId="cse_abcd"
      error={null}
      onDropGone={vi.fn<() => void>()}
      row={
        {
          kind: "action",
          id: "action-12",
          label: "N12",
          replaces: "",
          forecast: null,
          q: "",
          a: "t",
          item: null,
          cards: {},
          ...over,
        } as unknown as Row
      }
    />,
  );

describe("上の枠の見込み・出し直し", () => {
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

  it("報告は印だけ、出し直しは元の番号の文字と印を出す", async () => {
    await head({ forecast: { kind: "report" }, replaces: "N1" });
    await expect.element(page.getByRole("img", { name: "報告" })).toBeVisible();
    await expect
      .element(page.getByRole("img", { name: "N1 の出し直し" }))
      .toBeVisible();
    await expect.element(page.getByText("N1", { exact: true })).toBeVisible();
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
