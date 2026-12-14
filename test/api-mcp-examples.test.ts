import { describe, expect, it } from "vitest";
import { EXAMPLE_LIMITS } from "../shared/model/limits";
import { action } from "./helpers";
import { ME, OTHER, card, client } from "./mcp-client";

type Client = ReturnType<typeof client>;

const mark = async (
  { t }: Client,
  seq: number,
  kind = "actions",
  session = ME,
) => {
  const r = await t.ui("POST", `/sessions/${session}/${kind}/${seq}/example`);
  expect(r.status).toBe(201);
  return r.body.id as number;
};

const REPORT_CHOICES = [
  { key: "understood", label: "分かった" },
  {
    key: "unclear",
    label: "分かりにくい",
    kind: "withdrawn",
    reason: "sent_back",
  },
];

const examplesIn = (text: string) => text.split("<example>").length - 1;

describe("example_list", () => {
  it("returns a marked action with its title, question, forecast, choices, cards, on ok and on ng, without its number, decisions or comments", async () => {
    const c = client();
    await c.turn();
    await c.call("action_create", {
      ...action("並びを変える", { question: "変えてよいですか" }),
      cards: [card("why", "理由です", "なぜ")],
    });
    await c.call("item_settle", { item: "N1", outcome: "approved" });
    await c.t.ui("POST", `/sessions/${ME}/actions/1/comments`, {
      text: "コメントです",
    });
    await mark(c, 1);
    expect((await c.call("example_list", { kind: "action" })).text).toBe(
      [
        "<example>",
        "- title: 並びを変える",
        "  - kind: action",
        "  - question: 変えてよいですか",
        "  - forecast: ok high, need mid",
        "  - choices: ok / 直してほしい (withdrawn, sent_back) / やらない (withdrawn, rejected)",
        "  - card why (text): なぜ  \n  理由です",
        "  - on ok: 進める",
        "  - on ng: 止まる",
        "</example>",
        "",
      ].join("\n"),
    );
  });

  it("returns a marked request of the asked type only", async () => {
    const c = client();
    await c.turn();
    await c.call("request_create", {
      title: "作業です",
      type: "work",
      cards: [card("how", "手順")],
    });
    await c.call("request_create", {
      title: "報告です",
      type: "report",
      cards: [card("what", "結果")],
      choices: REPORT_CHOICES,
    });
    await mark(c, 1, "user-requests");
    await mark(c, 2, "user-requests");
    expect((await c.call("example_list", { kind: "report" })).text).toBe(
      [
        "<example>",
        "- title: 報告です",
        "  - kind: request (report)",
        "  - choices: 分かった / 分かりにくい (withdrawn, sent_back)",
        "  - card what (text): 結果",
        "</example>",
        "",
      ].join("\n"),
    );
    const work = (await c.call("example_list", { kind: "work" })).text;
    expect(work).toContain("- title: 作業です");
    expect(examplesIn(work)).toBe(1);
    expect((await c.call("example_list", { kind: "action" })).text).toBe(
      "No example of this kind is registered yet.\n",
    );
  });

  it("lists an image by its caption only", async () => {
    const c = client();
    await c.turn();
    await c.call("request_create", {
      title: "画面の報告",
      type: "report",
      choices: REPORT_CHOICES,
      cards: [
        {
          key: "shot",
          parts: [
            {
              part: "image",
              images: [
                {
                  source_url: "https://example.com/shot.png",
                  caption: "画面の写し",
                },
              ],
            },
          ],
        },
      ],
    });
    await mark(c, 1, "user-requests");
    const text = (await c.call("example_list", { kind: "report" })).text;
    expect(text).toContain("  - card shot (image): image: 画面の写し");
    expect(text).not.toContain("example.com");
  });

  it("returns examples marked in other sessions, and not removed ones", async () => {
    const c = client();
    await c.turn(OTHER);
    await c.call("action_create", action("よそのアクション"), OTHER);
    await c.call("action_create", action("外したアクション"), OTHER);
    await mark(c, 1, "actions", OTHER);
    const removed = await mark(c, 2, "actions", OTHER);
    await c.t.ui("DELETE", `/sessions/${OTHER}/examples/${String(removed)}`);
    await c.turn();
    const text = (await c.call("example_list", { kind: "action" })).text;
    expect(text).toContain("- title: よそのアクション");
    expect(text).not.toContain("外したアクション");
  });

  it(`returns at most ${String(EXAMPLE_LIMITS.picked)} of the marked examples`, async () => {
    const c = client();
    await c.turn();
    const titles = Array.from(
      { length: EXAMPLE_LIMITS.picked + 2 },
      (_, i) => `作業${String(i + 1)}`,
    );
    for (const [i, title] of titles.entries()) {
      await c.call("request_create", { title, cards: [card("how", "手順")] });
      await mark(c, i + 1, "user-requests");
    }
    const text = (await c.call("example_list", { kind: "work" })).text;
    expect(examplesIn(text)).toBe(EXAMPLE_LIMITS.picked);
    const returned = [...text.matchAll(/- title: (.+)/gu)].map((m) => m[1]);
    expect(returned.filter((title) => !titles.includes(String(title)))).toEqual(
      [],
    );
  });

  it("refuses a kind that is not action, work or report", async () => {
    const c = client();
    await c.turn();
    const r = await c.call("example_list", { kind: "request" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("kind must be one of action, work, report");
  });
});
