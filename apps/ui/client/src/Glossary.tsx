// Markdown.tsx が TermMark を読むので、このファイルは Markdown.tsx を import しない（循環させない）。
import {
  createContext,
  useContext,
  useMemo,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { ScreenTerm } from "../../../../shared/model/requests";
import { planTerms } from "./termPlan";

export interface GlossaryValue {
  terms: ReadonlyMap<string, readonly ScreenTerm[]>;
  open: (term: string) => void;
}

export const GlossaryContext = createContext<GlossaryValue>({
  terms: new Map(),
  open: () => {
    // terms が空なので、TermMark は render されず、open は呼ばれない。
  },
});

// sources は、呼ぶ側が useMemo で持つ（描くたびに新しい配列を渡すと、毎回計画し直す）。
export function useTermPlan(sources: readonly (string | null)[]): string[][] {
  const { terms } = useContext(GlossaryContext);
  return useMemo(() => planTerms(sources, [...terms.keys()]), [sources, terms]);
}

// button でなく role="button" の span にするのは、button は inline-block で描かれ、行をまたいで折り返せないため。
export function TermMark({
  term,
  children,
}: {
  term: string;
  children: ReactNode;
}) {
  const { open } = useContext(GlossaryContext);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") {
      return;
    }
    e.preventDefault();
    open(term);
  };
  return (
    <span
      className="gl"
      role="button"
      tabIndex={0}
      aria-haspopup="dialog"
      data-term={term}
      onClick={() => {
        open(term);
      }}
      onKeyDown={onKeyDown}
    >
      {children}
    </span>
  );
}
