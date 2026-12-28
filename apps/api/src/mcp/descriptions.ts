// MCP のツールの description には、使い方（入力の書き方・結果・エラーの直し方）だけを書く。
// いつ・何を登録するかの判断は、エージェントのスキルが受け持つ。
// エージェントが読む文なので英語で書く。
// 上限の数値は shared/model/limits.ts の定数から入れ、description の文に数値を書き写さない。
import {
  DIFF_LIMITS,
  EXAMPLE_LIMITS,
  IMAGE_LIMITS,
  IMAGE_TYPES,
  PENDING_LIMITS,
  QUANTITY_LIMITS,
  TERM_LOOKUP_LIMITS,
  TEXT_LIMITS,
} from "../../../../shared/model/limits";
import { TONES } from "../../../../shared/tone";
import { DETAIL_FIELDS, itemListCall, REPLY_FIELDS } from "./fields";
import { KEEP_NAMES } from "./schema-parts";
import {
  ACTION_CREATE_EXAMPLE,
  PART_PAIRS,
  REQUEST_CREATE_EXAMPLE,
} from "./examples";

const lines = (...rows: string[]) => rows.join("\n");

const example = (value: object) =>
  `Example. The values only show the shape; write every value shown to the user in the language the user writes in. ${KEEP_NAMES}\n${JSON.stringify(value)}`;

// action_create と request_create のカードの部品の書き方。
// Codex は入力の JSON Schema が 5,000 バイトを超えると、その中の description を全部消すので、ツールの description に置く。
const PARTS_GUIDE = lines(
  "Choose the card parts by what you want to show. In a text part, give the key points and what the other parts show. The pairs below are examples side by side; their order is not a priority.",
  ...PART_PAIRS.map(
    (pair) =>
      `- To show ${pair.show}\n  - Avoid: ${pair.avoid}\n  - Instead: ${pair.instead}: ${JSON.stringify(pair.part)}`,
  ),
);

const PART_RULES = lines(
  "How to write each part:",
  `- text: Markdown, at most ${TEXT_LIMITS.max} characters (a warning above ${TEXT_LIMITS.warn}). Put a blank line where the topic changes. Mark what the user should look at with :tone[text]{name} (name: ${TONES.join(", ")}).`,
  `- diff: at most ${DIFF_LIMITS.lines} lines. Every line starts with a space (unchanged), + or -. No @@ lines and no ---/+++ headers. Put each changed line directly under the line it replaces, one pair at a time.`,
  "- mermaid: use flowchart TD. Mark a node the user should look at as A[...]:::problem, and never write classDef.",
  `- quantity: a label of at most ${QUANTITY_LIMITS.labelMax} characters, at most ${QUANTITY_LIMITS.items} bars, at most ${QUANTITY_LIMITS.marks} reference lines.`,
  `- image: 1 to ${IMAGE_LIMITS.perPart} images. Do not put secrets or personal data in an image.`,
  "- map: place takes q, a shop name or an address; directions takes origin and destination.",
);

const REPLACE_RULES = lines(
  "Re-submitting (replaces):",
  "- Send only the changed cards, each with its key. Unsent keys carry over. To add, remove or reorder cards, list every key to keep in order. question and choices carry over when omitted; title and the rest are written every time.",
  "- The result lists the card order and marks changed cards with *. If that is not what you meant, re-submit again.",
  "- If the item has been sent back 2 or more times in a row, the result says so; follow it.",
);

const RESULT_NOTE = lines(
  "Result: the number (N3) on the first line, then the card order, then any warnings. Warnings do not mean failure; the item is registered. Errors come back with isError and say how to fix the input; nothing is recorded then.",
);

export const ITEM_LIST_DESCRIPTION = lines(
  "Read this session as one timeline, oldest first, times in UTC: when each action, request and deferral was registered and, if selected in fields, what the user answered. Every registration has its number, kind, title, whether it is settled, the turn, the numbers it re-submits and was re-submitted as, and for a deferral the action it was moved from.",
  "include_decided chooses which items to read: false for pending ones only, true for settled ones too.",
  "fields chooses what else to return:",
  "- question, choices, cards, ok_forecast, need_forecast, on_ok, on_ng, revisit_when: that input of the item, under its registration.",
  "- decisions: choices pressed on the screen, and decisions recorded by the agent with their reasons. Undone choices are left out.",
  "- comments: comments written on the screen, each once, under the number it was written on. Deleted comments are left out.",
  "- messages: the user's chat messages as written. All of them are returned whatever include_decided is. When a turn has no stored message, the first line says so.",
  `To read the user's replies again, for example before continuing earlier work, call ${itemListCall(true, REPLY_FIELDS)}. To read what is pending, call ${itemListCall(false, DETAIL_FIELDS)}.`,
  "cards with include_decided true returns the full cards of every settled item and can be very long; to read a few of them, use item_get.",
  "With sessions, read other sessions instead of the current one. Give each full session id; a truncated id cannot be resolved.",
  "Read-only.",
);

export const ITEM_GET_DESCRIPTION = lines(
  "Read everything about one action or request by its number (N3): cards, choices, the decision history and comments. Works for settled items and items moved to a deferral too.",
  "Use it to read what the user answered or commented, and to read the cards of an item before re-submitting it. Numbers are shared by actions and requests. If a number is both an action and a request (old data), both are returned.",
  "Deferrals (D numbers) are not read here; item_list shows them.",
  "Read-only.",
);

const READ_EXAMPLES_FIRST =
  "Before your first item of a kind in a session, call example_list and write like its examples.";

export const ACTION_CREATE_DESCRIPTION = lines(
  "Register one action: something you will do that needs the user's approval, shown on the user's screen as cards with buttons. It also re-submits an action (replaces) and brings a deferral back (resumes). Register everything you can submit now in one turn.",
  READ_EXAMPLES_FIRST,
  "Fill title, question, choices, cards, ok_forecast, need_forecast, on_ok and on_ng. Every text value is shown to the user, so write it in the language the user writes in.",
  `- A new action needs choices (2 to 4 buttons) and at least one card. At most ${PENDING_LIMITS.max} actions can be pending in a session.`,
  PARTS_GUIDE,
  PART_RULES,
  REPLACE_RULES,
  RESULT_NOTE,
  example(ACTION_CREATE_EXAMPLE),
);

export const REQUEST_CREATE_DESCRIPTION = lines(
  "Register one request: something the user does outside the conversation (type work), or findings and finished work for the user to read and confirm (type report). Use an action instead when you do the work and the user only approves.",
  READ_EXAMPLES_FIRST,
  "A reply comes back as a comment on the request. Never ask the user for a secret in a comment; say where to put it.",
  PARTS_GUIDE,
  PART_RULES,
  REPLACE_RULES,
  RESULT_NOTE,
  example(REQUEST_CREATE_EXAMPLE),
);

export const DEFERRAL_CREATE_DESCRIPTION = lines(
  "Put aside something you will not do now but later, before it has become an action. It does not appear on the user's screen; only its count is told to you at the start and the end of a turn. No approval is needed.",
  "To postpone an action that is already registered, use item_settle with outcome deferred instead. To bring a deferral back, call action_create with resumes. To drop one, call item_settle with outcome withdrawn.",
  "Result: the number of the deferral (D2).",
);

export const ITEM_SETTLE_DESCRIPTION = lines(
  "Record how one item was settled. Choices the user presses on the screen are recorded by the screen itself; call this only when the user answered in chat, when you withdraw an item yourself, when your own reading of the answer differs from the pressed choice, or when you postpone an action.",
  "outcome:",
  "- approved: the action is approved in full. No other field.",
  "- partially_approved: only part of the action is approved. note says which part was approved and which was left out. Do nothing outside the approved part.",
  "- withdrawn: the action, request or deferral is dropped. reason is required: rejected (the user said ng), sent_back (the user raised a question, a point or an objection; then fix and re-submit with replaces), unneeded (you judged it unnecessary). note is an optional supplement.",
  "- completed: the request is done. Record it when the user says so in chat or in a comment and what you asked for has come back; do not record it before that. note says what you received and where it went; never write a secret value in it.",
  "- deferred: the action is moved to a deferral. revisit_when is the condition for bringing it back. The result gives the deferral number (D2).",
  "A number that is both an action and a request (old data) is refused without recording; ask the user to answer on the screen. A deferral (D) can only be withdrawn here. An item that already has a decision is refused with already_decided.",
  "Result: one line saying what was recorded and the turn. A withdrawal with sent_back also says how many times in a row the same matter was sent back, when that is 2 or more.",
);

export const TERM_LIST_DESCRIPTION = lines(
  "Look up words in the glossary, which is shared by all sessions. terms is required: give the words you are about to register or want to check. The whole glossary is never returned.",
  `For each word you give, the result lists every explanation of the same word (case is ignored), and up to ${TERM_LOOKUP_LIMITS.relatedPerWord} explanations of words that contain it or that it contains. If more match, the result says how many were left out; look up a longer word to narrow them. There is no paging.`,
  "Each explanation has its id, which term_write edit, delete and restore need, and the workspace of the session that registered it. Explanations the user deleted on the screen are listed apart, under the word they matched, with the same limit.",
  "Call it before term_write add, to check that you do not duplicate a word or register the same meaning under another spelling.",
  "Read-only.",
);

export const TERM_WRITE_DESCRIPTION = lines(
  "Write the glossary, which the screen uses to underline a word on its first appearance in the cards; tapping it opens the explanations. Register a word when the user says they do not understand it, or when your cards use a word the user probably does not know (internal names, file names). Do not register common words, words with an explanation of the same meaning, or words coined during this work; rewrite those. No approval is needed.",
  "method:",
  "- add: needs term and body. The same word can have several explanations; add never overwrites. The result gives the new id. If the user deleted an explanation of that word on the screen, the result says so after registering; decide yourself how to handle it.",
  "- edit: needs id and body. Replaces the text of one explanation; the word does not change. A deleted explanation cannot be edited; restore it first. To change the word, delete the explanation and add it under the new word.",
  "- delete: needs id. Deletes one explanation (a wrongly added or unneeded one). The word cannot be used here; to remove a word, delete every explanation of it.",
  "- restore: needs id. Brings a deleted explanation back with the same id.",
  "Write a body as a short text for a reader who does not know the word, only as much as is needed to keep reading the card. :tone and :icon notation works as in a text part.",
);

export const EXAMPLE_LIST_DESCRIPTION = lines(
  "Read examples the user marked on the screen as well written. They are shared by all sessions.",
  `kind is required: action, work or report. The result gives up to ${EXAMPLE_LIMITS.picked} examples of that kind, picked at random, each in <example> tags with its title, question, choices and cards. Images are listed by caption only.`,
  "Follow how they are written (how the cards are split and ordered, and the wording), not what they say.",
  "Read-only.",
);

export const IMAGE_UPLOAD_CREATE_DESCRIPTION = lines(
  "Get a one-time URL to upload an image file for a card, because this server cannot read your files. Give the content type and the exact size in bytes of the file.",
  "The result has the image_id, the URL and a curl command; run it with the path of the file. The URL works once and expires after a few minutes. Then put the image_id in an image part of action_create or request_create in this session; an image_id from another session is refused.",
  `Supported types: ${IMAGE_TYPES.join(", ")}, at most ${IMAGE_LIMITS.bytes} bytes. Do not upload secrets or personal data. For an image on the web, use source_url instead.`,
  "Nothing is recorded until you register the card.",
);
