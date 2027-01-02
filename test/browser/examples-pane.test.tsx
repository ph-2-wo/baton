import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { queryClient } from "../../apps/ui/client/src/queries";
import {
  count,
  example,
  examplesServer,
  fullExamples,
  star,
  writesDone,
} from "./examples-helpers";
import { fakeState, holdWrites } from "./gateway-fake";
import { GRID_WINDOW, resize, sidebar } from "./pc-helpers";
import { openScreen } from "./screen-helpers";

vi.mock(import("../../apps/ui/client/src/api"), async (importOriginal) =>
  (await import("./gateway-fake")).gatewayFake(await importOriginal()),
);

const pane = () => page.getByRole("complementary", { name: "良い例" });
const paneRows = () => pane().getByRole("listitem");
const commentButton = () =>
  page
    .getByRole("toolbar", { name: "操作" })
    .getByRole("button", { name: "コメント" });
const openWide = () =>
  openScreen(
    "/sessions/s1?at=N1",
    [],
    page.getByRole("button", { name: "サイドバー" }),
  );

async function openPane() {
  await openWide();
  await userEvent.click(
    sidebar().getByRole("button", { name: "良い例の一覧" }),
  );
  await expect.element(pane()).toBeVisible();
}

beforeEach(async () => {
  await resize(GRID_WINDOW);
  fakeState.server = examplesServer();
});

afterEach(async () => {
  await cleanup();
  queryClient.clear();
});

describe("良い例の一覧を出す右の枠", () => {
  it("サイドバーの下の端の星で、右の枠に開き、コメントの欄を開くと閉じる", async () => {
    fakeState.server.examples = [example(5, "action", 2)];
    await openPane();
    await expect.element(paneRows()).toHaveLength(1);
    await userEvent.click(commentButton());
    await expect.element(pane()).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("complementary", { name: "コメント" }))
      .toBeVisible();
  });
});

describe("良い例の一覧を右の枠に開いたまま押す星と戻すボタン", () => {
  it("付けた1件が、一覧のいちばん下に出る", async () => {
    fakeState.server.examples = [example(5, "action", 2)];
    await openPane();
    await userEvent.click(star("良い例にする"));
    await expect.element(paneRows()).toHaveLength(2);
    await expect.element(paneRows().nth(1)).toHaveTextContent("N1Action 1o/r");
    await expect.element(count("2/30")).toBeVisible();
  });

  it("下へ送っても、件数が見えたままになる", async () => {
    fakeState.server.examples = fullExamples();
    await openPane();
    paneRows().nth(29).element().scrollIntoView();
    await expect.element(paneRows().nth(0)).not.toBeInViewport();
    await expect.element(count("30/30")).toBeInViewport({ ratio: 1 });
  });

  it("件数が、閉じるボタンに重ならない", async () => {
    fakeState.server.examples = fullExamples();
    await openPane();
    await userEvent.click(pane().getByRole("button", { name: "閉じる" }));
    await expect.element(pane()).not.toBeInTheDocument();
  });

  it("コメントの欄を出しているときに押して一覧が開いても、書きかけは残る", async () => {
    fakeState.server.examples = fullExamples();
    await openWide();
    await userEvent.click(commentButton());
    const box = page
      .getByRole("complementary", { name: "コメント" })
      .getByRole("textbox");
    await userEvent.fill(box, "書きかけ");
    await userEvent.click(star("良い例にする"));
    await expect.element(pane()).toBeVisible();
    await userEvent.click(commentButton());
    await expect.element(box).toHaveValue("書きかけ");
  });

  it("戻すのを送っている間にほかの行を外しても、戻した行は外した表示に戻らない", async () => {
    fakeState.server.examples = fullExamples();
    await openPane();
    const first = paneRows().nth(0);
    const remove = first.getByRole("button", { name: "外す" });
    await userEvent.click(remove);
    await expect.element(count("29/30")).toBeVisible();
    const release = holdWrites(fakeState.server, ["restoreExample"]);
    await userEvent.click(first.getByRole("button", { name: "戻す" }));
    await userEvent.click(
      paneRows().nth(1).getByRole("button", { name: "外す" }),
    );
    await expect.element(count("28/30")).toBeVisible();
    await expect.element(remove).toBeDisabled();
    release();
    await expect.element(count("29/30")).toBeVisible();
    await expect.element(remove).toBeEnabled();
  });

  it("一覧で外した1件を星で付け直すと、外した行が元に戻る", async () => {
    fakeState.server.examples = [
      example(5, "action", 1),
      example(6, "action", 2),
    ];
    await openPane();
    const first = paneRows().nth(0);
    await userEvent.click(first.getByRole("button", { name: "外す" }));
    await userEvent.click(star("良い例にする"));
    await expect
      .element(first.getByRole("button", { name: "外す" }))
      .toBeVisible();
    await expect.element(paneRows()).toHaveLength(2);
  });

  it("外した所を別の1件で埋めてから戻すと、文を出さず、外したままにする", async () => {
    fakeState.server.examples = fullExamples();
    await openPane();
    const first = paneRows().nth(0);
    await userEvent.click(first.getByRole("button", { name: "外す" }));
    await expect.element(count("29/30")).toBeVisible();
    await userEvent.click(star("良い例にする"));
    await expect.element(count("30/30")).toBeVisible();
    await userEvent.click(first.getByRole("button", { name: "戻す" }));
    await writesDone();
    await expect
      .element(first.getByRole("button", { name: "戻す" }))
      .toBeEnabled();
    await expect.element(count("30/30")).toBeVisible();
    await expect
      .element(page.getByText("戻せませんでした"))
      .not.toBeInTheDocument();
  });
});
