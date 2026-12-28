// このファイルの JSON Schema はエージェントに入力の形を伝えるためのもので、値の検証は shared/model/ のスキーマが行う。
// image_upload_create の入力の検証は、mcp/upload.ts のスキーマが行う。
// 上限と列挙は、検証するスキーマと同じ shared/model/limits.ts の定数から作る。
import { EXAMPLE_KINDS } from "../../../../shared/model/actions";
import {
  ACTION_CARD_LIMITS,
  CARD_HEIGHT,
  CARD_LIMITS,
  CHOICE_LIMITS,
  IMAGE_LIMITS,
  IMAGE_TYPES,
  LEVELS,
  QUESTION_MAX_LENGTH,
  REASONS,
  TERM_LIMITS,
  TERM_LOOKUP_LIMITS,
  TITLE_MAX_LENGTH,
} from "../../../../shared/model/limits";
import { LIST_FIELDS } from "./fields";
import {
  REPLACES_DESCRIPTION,
  choices,
  order,
  replaces,
  terms,
} from "./schema-item";
import {
  NOTATION_SHORT,
  USER_LANGUAGE,
  card,
  line,
  object,
  string,
} from "./schema-parts";

const TITLE = line(
  `What will be done (or what is asked), at most ${TITLE_MAX_LENGTH} characters. ${USER_LANGUAGE}`,
  { maxLength: TITLE_MAX_LENGTH },
);
const QUESTION = line(
  `What the user is asked, shown at the top of the screen, at most ${QUESTION_MAX_LENGTH} characters. Omit to show the title. ${USER_LANGUAGE}`,
  { maxLength: QUESTION_MAX_LENGTH },
);
const FORECAST = (what: string) => ({ enum: [...LEVELS], description: what });
const SESSIONS = {
  type: "array",
  items: string(
    "Full id of another session, in the same form as the id each session sends in its session header.",
    {
      minLength: 1,
    },
  ),
  minItems: 1,
  maxItems: 8,
  description:
    "Read these sessions instead of the current one. Give the full id (a truncated id cannot be resolved). With several ids, each result gets a heading in the order given. An id from mcp__claude-code-remote__list_sessions starts with session_; replace that prefix with cse_.",
};

export const ITEM_LIST_INPUT = object(
  {
    include_decided: {
      type: "boolean",
      description:
        "true: read settled items and deferrals too. false: read pending ones only. Does not affect messages.",
    },
    fields: {
      type: "array",
      items: { enum: [...LIST_FIELDS] },
      description:
        "What to return besides the registrations. An empty array returns the registrations only.",
    },
    sessions: SESSIONS,
  },
  ["include_decided", "fields"],
);

export const ITEM_GET_INPUT = object(
  {
    item: string(
      "Number of the action or request, for example N3. Deferrals (D) are shown by item_list.",
      { pattern: "^[Nn]?[1-9][0-9]*$" },
    ),
    sessions: SESSIONS,
  },
  ["item"],
);

export const ACTION_CREATE_INPUT = object(
  {
    title: TITLE,
    question: QUESTION,
    choices: choices(
      ["approved", "withdrawn"],
      ["key", "label", "kind"],
      `Buttons on the screen, ${CHOICE_LIMITS.min} to ${CHOICE_LIMITS.max}. Required for a new action. On a re-submission, omit to carry over the previous ones. The pressed choice is recorded as the decision as is. Usual choices: ok (kind approved), a send-back choice (kind withdrawn, reason sent_back), a no choice (kind withdrawn, reason rejected). Mark at most one recommended.`,
    ),
    cards: {
      ...card(ACTION_CARD_LIMITS.max),
      description: `Cards that give the reasons and the evidence for the decision. At least one for a new action (at most ${ACTION_CARD_LIMITS.max}, a warning above ${ACTION_CARD_LIMITS.warn}). On a re-submission, only the changed cards. One topic per card. The first card gives the premise (what this is about and how things stand now) and then what the problem is. Put in the cards what you found or finished that this action rests on; do not leave it only in your reply. If it does not fit, also submit it as a report with request_create (type report), in addition to this action. A card taller than ${CARD_HEIGHT.max} screens is refused; split by topic when it is too big.`,
    },
    order,
    ok_forecast: FORECAST("How likely the user is to answer ok."),
    need_forecast: FORECAST(
      "How likely it is that asking the user is needed at all. Use low only when the answer is obvious without asking.",
    ),
    on_ok: string(
      `The skill or procedure to use when the answer is ok. ${NOTATION_SHORT} ${USER_LANGUAGE}`,
      { minLength: 1 },
    ),
    on_ng: string(
      `The skill or procedure to use when the answer is ng. ${NOTATION_SHORT} ${USER_LANGUAGE}`,
      { minLength: 1 },
    ),
    replaces: { ...replaces, description: REPLACES_DESCRIPTION },
    resumes: {
      type: "integer",
      minimum: 1,
      description:
        "Set only when bringing a deferral back: the D number without the D (D2 is 2). The deferral is recorded as resumed together with this registration.",
    },
    terms,
  },
  ["title", "cards", "ok_forecast", "need_forecast", "on_ok", "on_ng"],
);

export const REQUEST_CREATE_INPUT = object(
  {
    title: TITLE,
    type: {
      enum: ["work", "report"],
      description:
        "work (default): the user does something outside the conversation. report: the user reads and confirms findings or finished work; if the user sends it back as unclear, rewrite it and re-submit with replaces. On a re-submission, omit to keep the previous type.",
    },
    question: QUESTION,
    choices: {
      ...choices(
        ["completed", "withdrawn"],
        ["key", "label"],
        `Buttons on the screen, ${CHOICE_LIMITS.min} to ${CHOICE_LIMITS.max}. Required for a report; the usual pair is a completed choice (understood) and a withdrawn choice with reason sent_back (unclear). Omit for a work request: the screen then shows a done button. With choices, the pressed choice is the decision as is. A choice has kind completed (default) or withdrawn (with reason). Send null on a re-submission of a work request to remove them. On a re-submission, omit to carry over the previous ones.`,
      ),
      type: ["array", "null"],
    },
    cards: {
      ...card(CARD_LIMITS.count),
      description: `Cards (at most ${CARD_LIMITS.count}). May be omitted when there is none. On a re-submission, only the changed cards. For a work request, give the steps (including the branch points on the screen the user will see, the URL to open, why it is needed and the evidence) and what to send back. Also put in the cards of a work request what you found or finished that the request rests on; do not leave it only in your reply. A reply comes back as a comment on the request. One topic per card. A card taller than ${CARD_HEIGHT.max} screens is refused; split by topic when it is too big.`,
    },
    order,
    replaces: { ...replaces, description: REPLACES_DESCRIPTION },
    terms,
  },
  ["title"],
);

export const DEFERRAL_CREATE_INPUT = object(
  {
    title: line(`What to do later. ${USER_LANGUAGE}`),
    revisit_when: line(`The condition for bringing it back. ${USER_LANGUAGE}`),
  },
  ["title", "revisit_when"],
);

export const ITEM_SETTLE_INPUT = object(
  {
    item: string(
      "Number to settle: N3 for an action or a request, D2 for a deferral.",
      { pattern: "^[NDnd]?[1-9][0-9]*$" },
    ),
    outcome: {
      enum: [
        "approved",
        "partially_approved",
        "withdrawn",
        "completed",
        "deferred",
      ],
      description:
        "approved / partially_approved / deferred: for an action. completed: for a request. withdrawn: for an action, a request or a deferral.",
    },
    reason: {
      enum: [...REASONS],
      description:
        "Required with withdrawn: rejected (the user said ng), sent_back (the user raised a question, a point or an objection), unneeded (you judged it unnecessary).",
    },
    note: string(
      `partially_approved: required, which part was approved and which was left out. withdrawn, completed, deferred: optional supplement. Not accepted with approved. ${USER_LANGUAGE}`,
      { minLength: 1 },
    ),
    revisit_when: line(
      `Required with deferred: the condition for bringing it back. ${USER_LANGUAGE}`,
    ),
  },
  ["item", "outcome"],
);

export const EXAMPLE_LIST_INPUT = object(
  {
    kind: {
      enum: [...EXAMPLE_KINDS],
      description:
        "The kind you are about to write: action, work (a request of type work) or report (a request of type report).",
    },
  },
  ["kind"],
);

export const TERM_LIST_INPUT = object(
  {
    terms: {
      type: "array",
      items: line(
        `A word to look up, as written in the cards. No leading or trailing space, at most ${TERM_LIMITS.termMax} characters.`,
        { maxLength: TERM_LIMITS.termMax },
      ),
      minItems: 1,
      maxItems: TERM_LIMITS.perRegistration,
      description: `The words to look up, 1 to ${TERM_LIMITS.perRegistration}. For each word, every explanation of the same word is returned, and up to ${TERM_LOOKUP_LIMITS.relatedPerWord} of words that contain it or that it contains; the rest are counted. Case is ignored. Also list other spellings you can think of: a rephrasing that shares no characters with the word is not matched.`,
    },
  },
  ["terms"],
);

export const TERM_WRITE_INPUT = object(
  {
    method: {
      enum: ["add", "edit", "delete", "restore"],
      description:
        "add: a new explanation (the same word may have several). edit: replace the text of one explanation. delete: delete one explanation. restore: bring a deleted explanation back with the same id.",
    },
    term: line(
      `add only: the word, as written in the cards. No leading or trailing space, at most ${TERM_LIMITS.termMax} characters. ${USER_LANGUAGE}`,
      { maxLength: TERM_LIMITS.termMax },
    ),
    id: {
      type: "integer",
      minimum: 1,
      description:
        "edit, delete, restore: the id of the explanation (see term_list).",
    },
    body: string(
      `add, edit: the explanation, at most ${TERM_LIMITS.bodyMax} characters. ${NOTATION_SHORT} ${USER_LANGUAGE}`,
      { minLength: 1, maxLength: TERM_LIMITS.bodyMax },
    ),
  },
  ["method"],
);

export const IMAGE_UPLOAD_CREATE_INPUT = object(
  {
    content_type: {
      enum: [...IMAGE_TYPES],
      description:
        "The type of the file. The upload must send the same Content-Type.",
    },
    size: {
      type: "integer",
      minimum: 1,
      maximum: IMAGE_LIMITS.bytes,
      description:
        "The exact size of the file in bytes (for example from wc -c). The upload must send exactly this many bytes.",
    },
  },
  ["content_type", "size"],
);
