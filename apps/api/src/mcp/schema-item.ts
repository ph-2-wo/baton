import {
  CHOICE_LIMITS,
  KEY_PATTERN,
  REASONS,
  TERM_LIMITS,
} from "../../../../shared/model/limits";
import {
  NOTATION_SHORT,
  USER_LANGUAGE,
  line,
  object,
  string,
  type Json,
} from "./schema-parts";

export const REPLACES_DESCRIPTION =
  "Set only when re-submitting. The old item is withdrawn and the new one registered together. Allowed when the old item is pending, or when the user pressed a withdrawn choice on the screen. Send only the cards that changed (with their key); cards you do not send are carried over from the previous version.";

export const replaces = object(
  {
    seq: {
      type: "integer",
      minimum: 1,
      description: "Number of the item to replace, without the N (N4 is 4).",
    },
    reason: {
      enum: [...REASONS],
      description:
        "Why the old one is withdrawn. Required, but not recorded when the user already pressed a choice.",
    },
    note: string(`Supplement to the withdrawal. ${USER_LANGUAGE}`, {
      minLength: 1,
    }),
  },
  ["seq", "reason"],
);

const ORDER_DESCRIPTION =
  "Only with replaces, and only to add, remove or reorder cards: every card key to keep, in the order to show. A new key must be listed here.";

export const order = {
  type: "array",
  items: string("A card key."),
  minItems: 1,
  description: ORDER_DESCRIPTION,
};

export const terms = {
  type: "array",
  maxItems: TERM_LIMITS.perRegistration,
  description: `Glossary entries to add in the same write, for words the user may not know; call term_list with those words first. At most ${TERM_LIMITS.perRegistration}. The same word cannot appear twice. If the registration is refused, nothing is added.`,
  items: object(
    {
      term: line(
        `The word, as written in the cards. No leading or trailing space, at most ${TERM_LIMITS.termMax} characters. ${USER_LANGUAGE}`,
        { maxLength: TERM_LIMITS.termMax },
      ),
      body: string(
        `Short explanation, at most ${TERM_LIMITS.bodyMax} characters. ${NOTATION_SHORT} ${USER_LANGUAGE}`,
        { minLength: 1, maxLength: TERM_LIMITS.bodyMax },
      ),
    },
    ["term", "body"],
  ),
};

const choice = (kinds: string[], required: string[]): Json =>
  object(
    {
      key: string(
        `Name of the choice, unique within the item. Matches /${KEY_PATTERN.source}/.`,
        { pattern: KEY_PATTERN.source },
      ),
      label: line(
        `Button text, at most ${CHOICE_LIMITS.labelMax} characters. ${USER_LANGUAGE}`,
        { maxLength: CHOICE_LIMITS.labelMax },
      ),
      kind: { enum: kinds, description: "What pressing it records." },
      reason: { enum: [...REASONS], description: "Only with kind withdrawn." },
      recommended: {
        type: "boolean",
        description: "At most one choice may be recommended.",
      },
    },
    required,
  );

export const choices = (
  kinds: string[],
  required: string[],
  description: string,
): Json => ({
  type: "array",
  minItems: CHOICE_LIMITS.min,
  maxItems: CHOICE_LIMITS.max,
  items: choice(kinds, required),
  description,
});
