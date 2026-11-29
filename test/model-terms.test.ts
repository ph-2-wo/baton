// 入力と結果を表で並べるのが自然なので、パーサーを単位にする。
import { describe, expect, it } from "vitest";
import { TERM_LIMITS } from "../shared/model/limits";
import { parseTermRequest } from "../shared/model/parse";

describe("term validation", () => {
  const ok = { term: "tone", body: "説明" };
  const at = (v: unknown) => {
    const r = parseTermRequest(v);
    return r.ok ? "ok" : r.field;
  };

  it("accepts a word of 1 to TERM_LIMITS.termMax characters with spaces inside, and a body up to TERM_LIMITS.bodyMax characters", () => {
    expect(at(ok)).toBe("ok");
    expect(at({ ...ok, term: "pull request" })).toBe("ok");
    expect(at({ ...ok, term: "あ".repeat(TERM_LIMITS.termMax) })).toBe("ok");
    expect(at({ ...ok, term: "😀".repeat(TERM_LIMITS.termMax) })).toBe("ok");
    expect(at({ ...ok, body: "あ".repeat(TERM_LIMITS.bodyMax) })).toBe("ok");
    expect(at({ ...ok, body: "- 項目\n- `code`\n\n```\nblock\n```" })).toBe(
      "ok",
    );
  });

  it.each([
    ["an empty word", { ...ok, term: "" }],
    ["a word with a leading space", { ...ok, term: " tone" }],
    ["a word with a trailing space", { ...ok, term: "tone " }],
    ["a word with a leading full-width space", { ...ok, term: "\u{3000}tone" }],
    ["a word with a line break", { ...ok, term: "to\nne" }],
    ["a word with a trailing line break", { ...ok, term: "tone\n" }],
    [
      "a word over the limit",
      { ...ok, term: "a".repeat(TERM_LIMITS.termMax + 1) },
    ],
    ["a word that is not a string", { ...ok, term: 1 }],
    ["a missing word", { body: "説明" }],
  ])("refuses %s, naming term", (_, v) => {
    expect(at(v)).toBe("term");
  });

  it.each([
    ["an empty body", { ...ok, body: "" }],
    ["a blank body", { ...ok, body: " \n " }],
    [
      "a body over the limit",
      { ...ok, body: "あ".repeat(TERM_LIMITS.bodyMax + 1) },
    ],
    [
      "a body with a notation the screen cannot read",
      { ...ok, body: ":tone[x]{bogus}" },
    ],
    ["a missing body", { term: "tone" }],
  ])("refuses %s, naming body", (_, v) => {
    expect(at(v)).toBe("body");
  });

  it("refuses an unknown field and a body that is not an object", () => {
    expect(at({ ...ok, session_id: "x" })).toBe("session_id");
    expect(parseTermRequest([])).toMatchObject({
      ok: false,
      message: "body must be a JSON object",
    });
  });
});
