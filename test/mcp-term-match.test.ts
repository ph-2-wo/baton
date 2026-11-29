import { describe, expect, it } from "vitest";
import type { Term, UserDeletedTerm } from "../shared/model/requests";
import { TERM_LOOKUP_LIMITS } from "../shared/model/limits";
import { lookUpTerms } from "../apps/api/src/mcp/term-match";

const term = (id: number, word: string): Term => ({
  id,
  term: word,
  body: `about ${word}`,
  workspace: "o/r",
});
const deleted = (id: number, word: string): UserDeletedTerm => ({
  ...term(id, word),
  deleted_at: "2026-01-01T00:00:00Z",
});

const GLOSSARY = [
  term(1, "tone"),
  term(2, "tone mark"),
  term(3, "one"),
  term(4, "icon"),
];

const idsOf = (words: string[]) =>
  lookUpTerms(words, GLOSSARY, []).map((l) => l.terms.map((t) => t.id));

describe("lookUpTerms", () => {
  it("picks the same word, words that contain it and words it contains", () => {
    expect(idsOf(["tone"])).toEqual([[1, 2, 3]]);
  });

  it("picks a word contained in a longer word asked for", () => {
    expect(idsOf(["tone marker"])).toEqual([[1, 2, 3]]);
  });

  it("ignores case", () => {
    expect(idsOf(["TONE MARK"])).toEqual([[1, 2, 3]]);
  });

  it("returns an empty list for a word nothing matches", () => {
    expect(idsOf(["zzz"])).toEqual([[]]);
  });

  it("answers each word in the order given and merges a repeated word", () => {
    expect(
      lookUpTerms(["icon", "zzz", "icon"], GLOSSARY, []).map((l) => l.word),
    ).toEqual(["icon", "zzz"]);
  });

  it("applies the same rule to the explanations the user deleted", () => {
    const [l] = lookUpTerms(
      ["tone"],
      [],
      [deleted(5, "tone"), deleted(6, "icon")],
    );
    expect(l?.deleted_by_user.map((t) => t.id)).toEqual([5]);
  });

  describe("the limit on words that only contain or are contained", () => {
    const LIMIT = TERM_LOOKUP_LIMITS.relatedPerWord;
    const longer = (n: number) =>
      Array.from({ length: n }, (_, i) => term(100 + i, `key${i}`));

    it("returns all of them at the limit and counts none as left out", () => {
      const [l] = lookUpTerms(["key"], longer(LIMIT), []);
      expect({ shown: l?.terms.length, omitted: l?.omitted }).toEqual({
        shown: LIMIT,
        omitted: 0,
      });
    });

    it("returns the first ones in order and counts the rest, one over the limit", () => {
      const [l] = lookUpTerms(["key"], longer(LIMIT + 1), []);
      expect({ ids: l?.terms.map((t) => t.id), omitted: l?.omitted }).toEqual({
        ids: Array.from({ length: LIMIT }, (_, i) => 100 + i),
        omitted: 1,
      });
    });

    it("returns every explanation of the same word, however many, besides the limited ones", () => {
      const same = Array.from({ length: LIMIT + 2 }, (_, i) =>
        term(200 + i, "Key"),
      );
      const [l] = lookUpTerms(["key"], [...same, ...longer(LIMIT + 3)], []);
      expect({
        same: l?.terms.filter((t) => t.term === "Key").length,
        all: l?.terms.length,
        omitted: l?.omitted,
      }).toEqual({
        same: LIMIT + 2,
        all: LIMIT + 2 + LIMIT,
        omitted: 3,
      });
    });

    it("applies the same limit to the explanations the user deleted, apart from the others", () => {
      const gone = longer(LIMIT + 4).map((t) => deleted(t.id, t.term));
      const [l] = lookUpTerms(["key"], longer(2), gone);
      expect({
        live: l?.terms.length,
        omitted: l?.omitted,
        deleted: l?.deleted_by_user.length,
        deletedOmitted: l?.deleted_omitted,
      }).toEqual({ live: 2, omitted: 0, deleted: LIMIT, deletedOmitted: 4 });
    });
  });
});
