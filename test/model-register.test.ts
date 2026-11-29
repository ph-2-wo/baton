// 入力と結果を表で並べるのが自然なので、パーサーを単位にする。
import { describe, expect, it } from "vitest";
import {
  CHOICE_LIMITS,
  QUESTION_MAX_LENGTH,
  TITLE_MAX_LENGTH,
} from "../shared/model/limits";
import { parseRegisterRequest } from "../shared/model/parse";
import { base, parsedBase, field } from "./model-fixtures";

describe("parseRegisterRequest", () => {
  it("accepts the smallest form and keeps the values as given", () => {
    expect(parseRegisterRequest(base)).toEqual({
      ok: true,
      value: parsedBase,
    });
  });

  it("requires choices for a new action, and says to write them", () => {
    const { choices: _choices, ...noChoices } = base;
    const r = parseRegisterRequest(noChoices);
    expect(field(r)).toBe("choices");
    expect(r.ok ? "" : r.message).toMatch(/required/u);
  });

  it("accepts no choices for a replacement (the previous ones carry over)", () => {
    const { choices: _choices, ...noChoices } = base;
    expect(
      parseRegisterRequest({
        ...noChoices,
        replaces: { seq: 1, reason: "sent_back" },
      }).ok,
    ).toBe(true);
  });

  it("requires at least one card for a new action", () => {
    const { cards: _cards, ...noCards } = base;
    expect(field(parseRegisterRequest(noCards))).toBe("cards");
    expect(field(parseRegisterRequest({ ...base, cards: [] }))).toBe("cards");
  });

  it("accepts no cards for a replacement (everything carried over)", () => {
    const { cards: _cards, ...noCards } = base;
    const r = parseRegisterRequest({
      ...noCards,
      replaces: { seq: 1, reason: "sent_back" },
    });
    expect(r).toMatchObject({ ok: true, value: { cards: [] } });
  });

  it("points the old fields to where they moved", () => {
    for (const [k, v] of [
      ["detail", "d"],
      ["risk_note", "r"],
      ["diffs", []],
    ] as const) {
      const r = parseRegisterRequest({ ...base, [k]: v });
      expect(r).toMatchObject({ ok: false, field: k });
      expect(r.ok ? "" : r.message).toMatch(/card/u);
    }
    expect(parseRegisterRequest({ ...base, foo: 1 })).toEqual({
      ok: false,
      field: "foo",
      message: "unknown field: foo",
    });
  });

  it("tells the form of a key when a card key or a choice key does not match it", () => {
    const form = "must match /^[a-z0-9][a-z0-9_-]{0,31}$/";
    expect(
      parseRegisterRequest({
        ...base,
        cards: [{ key: "Bad Key", parts: [{ part: "text", body: "b" }] }],
      }),
    ).toEqual({
      ok: false,
      field: "cards[0].key",
      message: `cards[0].key ${form}`,
    });
    expect(
      parseRegisterRequest({
        ...base,
        cards: [{ key: "Bad Key", part: "text", body: "b" }],
      }),
    ).toEqual({
      ok: false,
      field: "cards[0].key",
      message: `cards[0].key ${form}`,
    });
    const choices = [
      { key: "a", label: "x", kind: "approved" },
      { key: "Bad Key", label: "y", kind: "withdrawn" },
    ];
    expect(parseRegisterRequest({ ...base, question: "q?", choices })).toEqual({
      ok: false,
      field: "choices[1].key",
      message: `choices[1].key ${form}`,
    });
  });

  it("names the first of several unknown fields, in the order they were sent", () => {
    expect(parseRegisterRequest({ ...base, foo: 1, bar: 2 })).toEqual({
      ok: false,
      field: "foo",
      message: "unknown field: foo",
    });
    expect(parseRegisterRequest({ ...base, bar: 2, foo: 1 })).toEqual({
      ok: false,
      field: "bar",
      message: "unknown field: bar",
    });
  });

  it("rejects values outside the allowed set, naming the column", () => {
    expect(
      field(parseRegisterRequest({ ...base, ok_forecast: "medium" })),
    ).toBe("ok_forecast");
    expect(field(parseRegisterRequest({ ...base, need_forecast: 1 }))).toBe(
      "need_forecast",
    );
    expect(field(parseRegisterRequest({ ...base, on_ok: "" }))).toBe("on_ok");
    expect(field(parseRegisterRequest({ ...base, on_ng: undefined }))).toBe(
      "on_ng",
    );
    expect(field(parseRegisterRequest({ ...base, resumes: 0 }))).toBe(
      "resumes",
    );
    expect(
      field(
        parseRegisterRequest({ ...base, replaces: { seq: 1, reason: "nope" } }),
      ),
    ).toBe("reason");
    expect(field(parseRegisterRequest([]))).toBeUndefined();
  });

  it("limits title and question to one line of the agreed length", () => {
    expect(field(parseRegisterRequest({ ...base, title: "a\nb" }))).toBe(
      "title",
    );
    expect(
      field(
        parseRegisterRequest({ ...base, title: "あ".repeat(TITLE_MAX_LENGTH) }),
      ),
    ).toBe("ok");
    expect(
      field(
        parseRegisterRequest({
          ...base,
          title: "あ".repeat(TITLE_MAX_LENGTH + 1),
        }),
      ),
    ).toBe("title");
    expect(field(parseRegisterRequest({ ...base, question: "q?" }))).toBe("ok");
    expect(field(parseRegisterRequest({ ...base, question: "a\nb" }))).toBe(
      "question",
    );
    expect(field(parseRegisterRequest({ ...base, question: "" }))).toBe(
      "question",
    );
    expect(
      field(
        parseRegisterRequest({
          ...base,
          question: "あ".repeat(QUESTION_MAX_LENGTH + 1),
        }),
      ),
    ).toBe("question");
  });

  describe("choices", () => {
    const withChoices = (choices: unknown) =>
      parseRegisterRequest({ ...base, choices });
    const ok = {
      key: "ok",
      label: "進める",
      kind: "approved",
      recommended: true,
    };
    const fix = {
      key: "fix",
      label: "直す",
      kind: "withdrawn",
      reason: "sent_back",
    };

    it("accepts 2 to 4 choices, filling reason and recommended", () => {
      expect(withChoices([ok, fix])).toMatchObject({
        ok: true,
        value: {
          choices: [
            {
              key: "ok",
              label: "進める",
              kind: "approved",
              reason: null,
              recommended: true,
            },
            {
              key: "fix",
              label: "直す",
              kind: "withdrawn",
              reason: "sent_back",
              recommended: false,
            },
          ],
        },
      });
    });

    it("rejects a wrong count, duplicate keys, a reason on approved, a missing reason on withdrawn and two recommendations", () => {
      expect(field(withChoices([ok]))).toBe("choices");
      const five = Array.from({ length: CHOICE_LIMITS.max + 1 }, (_, i) => ({
        ...fix,
        key: `c${i}`,
      }));
      expect(field(withChoices(five))).toBe("choices");
      expect(field(withChoices([ok, { ...fix, key: "ok" }]))).toBe(
        "choices[1].key",
      );
      expect(field(withChoices([{ ...ok, reason: "rejected" }, fix]))).toBe(
        "choices[0].reason",
      );
      expect(field(withChoices([ok, { ...fix, reason: undefined }]))).toBe(
        "choices[1].reason",
      );
      expect(field(withChoices([ok, { ...fix, kind: "deferred" }]))).toBe(
        "choices[1].kind",
      );
      expect(
        field(
          withChoices([
            ok,
            { ...fix, label: "x".repeat(CHOICE_LIMITS.labelMax + 1) },
          ]),
        ),
      ).toBe("choices[1].label");
      expect(field(withChoices([ok, { ...fix, recommended: true }]))).toBe(
        "choices",
      );
    });
  });

  describe("order", () => {
    const replaces = { seq: 1, reason: "sent_back" };

    it("is accepted only with replaces", () => {
      expect(field(parseRegisterRequest({ ...base, order: ["why"] }))).toBe(
        "order",
      );
      expect(
        parseRegisterRequest({ ...base, replaces, order: ["why", "new"] }),
      ).toMatchObject({ ok: true, value: { order: ["why", "new"] } });
    });

    it("must be a non-empty list of distinct card keys", () => {
      expect(
        field(parseRegisterRequest({ ...base, replaces, order: [] })),
      ).toBe("order");
      expect(
        field(
          parseRegisterRequest({ ...base, replaces, order: ["why", "why"] }),
        ),
      ).toBe("order");
      expect(
        field(parseRegisterRequest({ ...base, replaces, order: ["Bad"] })),
      ).toBe("order");
    });

    it("tells only the first problem when the order has several", () => {
      expect(
        parseRegisterRequest({ ...base, replaces, order: [1, 1] }),
      ).toEqual({
        ok: false,
        field: "order",
        message: "order must be a non-empty array of card keys",
      });
    });
  });
});
