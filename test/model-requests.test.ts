// 入力と結果を表で並べるのが自然なので、パーサーを単位にする。
import { describe, expect, it } from "vitest";
import {
  CARD_LIMITS,
  CHOICE_LIMITS,
  COMMENT_MAX_LENGTH,
  COMMENT_TEMPLATE_MAX_LENGTH,
  QUESTION_MAX_LENGTH,
  TEXT_LIMITS,
  TITLE_MAX_LENGTH,
} from "../shared/model/limits";
import {
  parseApprovalRequest,
  parseChoiceRequest,
  parseCommentEditRequest,
  parseCommentRequest,
  parseCommentTemplateRequest,
  parseCompletionRequest,
  parseDeferralRegistration,
  parseDeferRequest,
  parseDoneRequest,
  parseSeqParam,
  parseTurnRequest,
  parseUserRequestRegistration,
  parseWithdrawalRequest,
} from "../shared/model/parse";
import { field, text } from "./model-fixtures";

describe("screen requests", () => {
  it("choice takes a key or null to unset", () => {
    expect(parseChoiceRequest({ key: "ok" })).toEqual({
      ok: true,
      value: { key: "ok" },
    });
    expect(parseChoiceRequest({ key: null })).toEqual({
      ok: true,
      value: { key: null },
    });
    expect(field(parseChoiceRequest({}))).toBe("key");
    expect(field(parseChoiceRequest({ key: "OK" }))).toBe("key");
  });

  it("comment takes text and an optional card_id within the length limit", () => {
    expect(parseCommentRequest({ text: "a" })).toEqual({
      ok: true,
      value: { text: "a" },
    });
    expect(parseCommentRequest({ text: "a", card_id: 3 })).toEqual({
      ok: true,
      value: { text: "a", card_id: 3 },
    });
    expect(field(parseCommentRequest({ text: "a", card_id: 0 }))).toBe(
      "card_id",
    );
    expect(field(parseCommentRequest({ text: "  " }))).toBe("text");
    expect(
      field(parseCommentRequest({ text: "x".repeat(COMMENT_MAX_LENGTH + 1) })),
    ).toBe("text");
    expect(field(parseCommentEditRequest({ text: "a", card_id: 1 }))).toBe(
      "card_id",
    );
    expect(parseCommentEditRequest({ text: "b" })).toEqual({
      ok: true,
      value: { text: "b" },
    });
  });

  it("comment template takes only a non-blank body within the length limit counted in characters", () => {
    expect(parseCommentTemplateRequest({ body: "a" })).toEqual({
      ok: true,
      value: { body: "a" },
    });
    expect(
      parseCommentTemplateRequest({
        body: "あ".repeat(COMMENT_TEMPLATE_MAX_LENGTH),
      }).ok,
    ).toBe(true);
    expect(
      parseCommentTemplateRequest({
        body: "😀".repeat(COMMENT_TEMPLATE_MAX_LENGTH),
      }).ok,
    ).toBe(true);
    expect(
      field(
        parseCommentTemplateRequest({
          body: "あ".repeat(COMMENT_TEMPLATE_MAX_LENGTH + 1),
        }),
      ),
    ).toBe("body");
    expect(field(parseCommentTemplateRequest({ body: "  " }))).toBe("body");
    expect(field(parseCommentTemplateRequest({}))).toBe("body");
    expect(field(parseCommentTemplateRequest({ body: 1 }))).toBe("body");
    expect(field(parseCommentTemplateRequest({ body: "a", card_id: 1 }))).toBe(
      "card_id",
    );
  });

  it("done takes a boolean, and a choice key only with done true", () => {
    expect(parseDoneRequest({ done: false })).toEqual({
      ok: true,
      value: { done: false },
    });
    expect(field(parseDoneRequest({ done: "yes" }))).toBe("done");
    expect(parseDoneRequest({ done: true, choice_key: "go" })).toEqual({
      ok: true,
      value: { done: true, choice_key: "go" },
    });
    expect(field(parseDoneRequest({ done: false, choice_key: "go" }))).toBe(
      "choice_key",
    );
    expect(field(parseDoneRequest({ done: true, choice_key: "Go!" }))).toBe(
      "choice_key",
    );
  });
});

describe("agent requests", () => {
  it("approval: full with or without partial false, partial requires note", () => {
    expect(parseApprovalRequest({})).toEqual({ ok: true, value: {} });
    expect(parseApprovalRequest({ partial: false })).toEqual({
      ok: true,
      value: { partial: false },
    });
    expect(parseApprovalRequest({ partial: true, note: "A だけ" })).toEqual({
      ok: true,
      value: { partial: true, note: "A だけ" },
    });
    expect(field(parseApprovalRequest({ partial: true }))).toBe("note");
    expect(field(parseApprovalRequest({ note: "n" }))).toBe("note");
    expect(field(parseApprovalRequest({ partial: "yes" }))).toBe("partial");
  });

  it("withdrawal requires an allowed reason", () => {
    expect(parseWithdrawalRequest({ reason: "sent_back", note: "n" })).toEqual({
      ok: true,
      value: { reason: "sent_back", note: "n" },
    });
    expect(field(parseWithdrawalRequest({ reason: "nope" }))).toBe("reason");
    expect(
      field(parseWithdrawalRequest({ reason: "rejected", note: "" })),
    ).toBe("note");
  });

  describe("user request choices", () => {
    const withChoices = (choices: unknown) =>
      parseUserRequestRegistration({ title: "t", choices });
    const go = { key: "go", label: "続ける" };
    const stop = { key: "stop", label: "やめる" };

    it("accepts 2 to 4 choices, filling recommended", () => {
      expect(withChoices([go, { ...stop, recommended: true }])).toEqual({
        ok: true,
        value: {
          title: "t",
          cards: [],
          choices: [
            {
              key: "go",
              label: "続ける",
              kind: "completed",
              reason: null,
              recommended: false,
            },
            {
              key: "stop",
              label: "やめる",
              kind: "completed",
              reason: null,
              recommended: true,
            },
          ],
        },
      });
    });

    it("takes kind completed when omitted, and withdrawn with a reason", () => {
      expect(
        withChoices([
          { ...go, kind: "completed" },
          { ...stop, kind: "withdrawn", reason: "sent_back" },
        ]),
      ).toMatchObject({
        ok: true,
        value: {
          choices: [
            { key: "go", kind: "completed", reason: null },
            { key: "stop", kind: "withdrawn", reason: "sent_back" },
          ],
        },
      });
    });

    it("accepts a work request without choices", () => {
      for (const type of [undefined, "work"]) {
        expect(
          parseUserRequestRegistration({ title: "t", type }),
        ).toMatchObject({ ok: true });
      }
    });

    it("leaves a report's missing choices to the store (it can only tell after the previous version is read)", () => {
      expect(
        parseUserRequestRegistration({ title: "t", type: "report" }),
      ).toMatchObject({ ok: true, value: { type: "report" } });
      expect(
        parseUserRequestRegistration({
          title: "t",
          type: "report",
          choices: [go, stop],
        }),
      ).toMatchObject({ ok: true, value: { type: "report" } });
    });

    it("accepts a report replacement without choices (the previous ones carry over)", () => {
      expect(
        parseUserRequestRegistration({
          title: "t",
          type: "report",
          replaces: { seq: 1, reason: "sent_back" },
        }),
      ).toMatchObject({ ok: true });
    });

    it("accepts null to remove the choices", () => {
      expect(withChoices(null)).toEqual({
        ok: true,
        value: { title: "t", cards: [], choices: null },
      });
    });

    it("rejects a withdrawn choice without a valid reason, a reason on a completed choice, and a kind that is not completed or withdrawn", () => {
      expect(field(withChoices([go, { ...stop, kind: "withdrawn" }]))).toBe(
        "choices[1].reason",
      );
      expect(
        field(
          withChoices([go, { ...stop, kind: "withdrawn", reason: "nope" }]),
        ),
      ).toBe("choices[1].reason");
      expect(
        field(
          withChoices([go, { ...stop, kind: "completed", reason: "rejected" }]),
        ),
      ).toBe("choices[1].reason");
      expect(field(withChoices([go, { ...stop, kind: "approved" }]))).toBe(
        "choices[1].kind",
      );
    });

    it("rejects the same things as an action's choices", () => {
      const five = Array.from({ length: CHOICE_LIMITS.max + 1 }, (_, i) => ({
        key: `k${i}`,
        label: "x",
      }));
      expect(field(withChoices([go]))).toBe("choices");
      expect(field(withChoices(five))).toBe("choices");
      expect(field(withChoices([go, { ...stop, key: "go" }]))).toBe(
        "choices[1].key",
      );
      expect(field(withChoices([go, { ...stop, key: "Stop" }]))).toBe(
        "choices[1].key",
      );
      expect(
        field(
          withChoices([
            go,
            { ...stop, label: "x".repeat(CHOICE_LIMITS.labelMax + 1) },
          ]),
        ),
      ).toBe("choices[1].label");
      expect(field(withChoices([go, { ...stop, label: "a\nb" }]))).toBe(
        "choices[1].label",
      );
      expect(
        field(
          withChoices([
            { ...go, recommended: true },
            { ...stop, recommended: true },
          ]),
        ),
      ).toBe("choices");
    });
  });

  describe("user request cards", () => {
    const replaces = { seq: 1, reason: "sent_back" };

    it("accepts a request without cards, and cards, question and order in the same form as an action's", () => {
      expect(parseUserRequestRegistration({ title: "t" })).toEqual({
        ok: true,
        value: { title: "t", cards: [] },
      });
      const cards = [
        text("how"),
        { key: "flow", part: "mermaid", body: "flowchart TD" },
      ];
      expect(
        parseUserRequestRegistration({ title: "t", question: "どれ", cards }),
      ).toEqual({
        ok: true,
        value: {
          title: "t",
          question: "どれ",
          cards: [
            { key: "how", parts: [{ part: "text", body: "b" }] },
            { key: "flow", parts: [{ part: "mermaid", body: "flowchart TD" }] },
          ],
        },
      });
      expect(
        field(
          parseUserRequestRegistration({
            title: "t",
            cards: [
              {
                key: "x",
                part: "text",
                body: "あ".repeat(TEXT_LIMITS.max + 1),
              },
            ],
          }),
        ),
      ).toBe("cards[0].body");
      expect(
        field(
          parseUserRequestRegistration({
            title: "t",
            question: "x".repeat(QUESTION_MAX_LENGTH + 1),
          }),
        ),
      ).toBe("question");
      expect(
        field(
          parseUserRequestRegistration({ title: "t", cards, order: ["how"] }),
        ),
      ).toBe("order");
      const many = Array.from({ length: CARD_LIMITS.count + 1 }, (_, i) =>
        text(`k${i}`),
      );
      expect(
        field(
          parseUserRequestRegistration({
            title: "t",
            cards: many.slice(0, CARD_LIMITS.count),
          }),
        ),
      ).toBe("ok");
      expect(
        field(parseUserRequestRegistration({ title: "t", cards: many })),
      ).toBe("cards");
      expect(
        parseUserRequestRegistration({ title: "t", type: "work" }),
      ).toMatchObject({ ok: true, value: { type: "work" } });
      expect(
        field(parseUserRequestRegistration({ title: "t", type: "memo" })),
      ).toBe("type");
      expect(
        parseUserRequestRegistration({
          title: "t",
          cards,
          order: ["flow", "how"],
          replaces,
        }),
      ).toMatchObject({ ok: true, value: { order: ["flow", "how"] } });
    });

    it("points the old steps and hand_back to where they moved", () => {
      for (const k of ["steps", "hand_back"]) {
        const r = parseUserRequestRegistration({ title: "t", [k]: "s" });
        expect(r).toMatchObject({ ok: false, field: k });
        expect(r.ok ? "" : r.message).toMatch(/card/u);
      }
    });
  });

  it("limits a user request's title like an action's", () => {
    expect(
      parseUserRequestRegistration({ title: "あ".repeat(TITLE_MAX_LENGTH) }).ok,
    ).toBe(true);
    expect(
      field(
        parseUserRequestRegistration({
          title: "あ".repeat(TITLE_MAX_LENGTH + 1),
        }),
      ),
    ).toBe("title");
    expect(field(parseUserRequestRegistration({ title: "a\nb" }))).toBe(
      "title",
    );
  });

  it("user request, completion, deferral and defer reject empty values and unknown fields", () => {
    expect(field(parseUserRequestRegistration({ title: "t", x: 1 }))).toBe("x");
    expect(parseCompletionRequest({})).toEqual({ ok: true, value: {} });
    expect(field(parseCompletionRequest({ note: "" }))).toBe("note");
    expect(
      parseDeferralRegistration({ title: "t", revisit_when: "w" }),
    ).toEqual({ ok: true, value: { title: "t", revisit_when: "w" } });
    expect(field(parseDeferralRegistration({ title: "t" }))).toBe(
      "revisit_when",
    );
    expect(parseDeferRequest({ revisit_when: "w", note: "n" })).toEqual({
      ok: true,
      value: { revisit_when: "w", note: "n" },
    });
    expect(field(parseDeferRequest({ revisit_when: "w", note: "" }))).toBe(
      "note",
    );
  });

  it("turn requires workspace and accepts optional agent, place and ts in the usage-record form", () => {
    expect(field(parseTurnRequest({}))).toBe("workspace");
    expect(
      parseTurnRequest({
        workspace: "o/r",
        agent: "codex",
        place: "local",
        ts: "2026-10-13T10:00:00.000Z",
      }),
    ).toEqual({
      ok: true,
      value: {
        workspace: "o/r",
        agent: "codex",
        place: "local",
        ts: "2026-10-13T10:00:00.000Z",
      },
    });
    expect(
      field(
        parseTurnRequest({ workspace: "o/r", ts: "2026-02-30T10:00:00.000Z" }),
      ),
    ).toBe("ts");
    expect(
      field(
        parseTurnRequest({ workspace: "o/r", claude_code_session_id: "u" }),
      ),
    ).toBe("claude_code_session_id");
    expect(field(parseTurnRequest({ workspace: "" }))).toBe("workspace");
    expect(field(parseTurnRequest({ workspace: "o/r", agent: "" }))).toBe(
      "agent",
    );
    expect(field(parseTurnRequest({ workspace: "o/r", place: "" }))).toBe(
      "place",
    );
  });

  it("turn refuses the former name repository, with or without workspace", () => {
    expect(field(parseTurnRequest({ repository: "o/r" }))).toBe("repository");
    expect(
      field(parseTurnRequest({ workspace: "o/r", repository: "o/r" })),
    ).toBe("repository");
  });

  it("seq in the path is a positive decimal integer", () => {
    expect(parseSeqParam("12")).toEqual({ ok: true, value: 12 });
    for (const raw of ["0", "01", "1.0", "-1", "a", "99999999999999999999"]) {
      expect(parseSeqParam(raw).ok).toBe(false);
    }
  });
});
