import { TERM_LOOKUP_LIMITS } from "../../../../shared/model/limits";
import type { Term, UserDeletedTerm } from "../../../../shared/model/requests";

export interface TermLookup {
  word: string;
  terms: Term[];
  omitted: number;
  deleted_by_user: UserDeletedTerm[];
  deleted_omitted: number;
}

const fold = (s: string) => s.toLowerCase();

function pick<T extends { term: string }>(word: string, list: T[]) {
  const w = fold(word);
  const shown: T[] = [];
  let related = 0;
  let omitted = 0;
  for (const t of list) {
    const x = fold(t.term);
    if (x === w) {
      shown.push(t);
    } else if (x.includes(w) || w.includes(x)) {
      if (related < TERM_LOOKUP_LIMITS.relatedPerWord) {
        shown.push(t);
        related += 1;
      } else {
        omitted += 1;
      }
    }
  }
  return { shown, omitted };
}

export function lookUpTerms(
  words: string[],
  terms: Term[],
  deletedByUser: UserDeletedTerm[],
): TermLookup[] {
  return [...new Set(words)].map((word) => {
    const live = pick(word, terms);
    const gone = pick(word, deletedByUser);
    return {
      word,
      terms: live.shown,
      omitted: live.omitted,
      deleted_by_user: gone.shown,
      deleted_omitted: gone.omitted,
    };
  });
}
