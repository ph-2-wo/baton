// MCP のツールの description には、使い方（入力の書き方・結果・エラーの直し方）だけを書く。
// いつ・何を登録するかの判断は、エージェントのスキルが受け持つ。
// エージェントが読む文なので英語で書く。
// 上限の数値は shared/model/limits.ts の定数から入れ、description の文に数値を書き写さない。
import {
  ACTION_CARD_LIMITS,
  CARD_HEIGHT,
  CARD_LIMITS,
  IMAGE_LIMITS,
  IMAGE_TYPES,
  PENDING_LIMITS,
  STALE_TURNS,
  TERM_LOOKUP_LIMITS,
} from "../../../../shared/model/limits";
import { ICONS } from "../../../../shared/notation";
import { TONES } from "../../../../shared/tone";

const lines = (...rows: string[]) => rows.join("\n");

const NOTATION = lines(
  "Notation in a text part's body, on_ok, on_ng and a glossary body (not in titles, labels or questions, which are shown as written):",
  `- :tone[text]{name} marks text the user should look at. name is one of ${TONES.join(", ")} (problem: a problem; key: look here; ok: confirmed; unknown: not confirmed, a guess). Write the text inside [] and exactly one name inside {}. Use it sparingly. In a mermaid part, mark a node as A[...]:::problem and never write classDef.`,
  `- :icon{name=clock} places an icon alone (no []). Names: ${ICONS.join(", ")}. The first four are the tone marks; to mean that, use :tone instead. Do not use icons as decoration.`,
  "- Any other :word (10:30, key:value) is plain text. To show the notation itself, escape the colon (\\:tone) or put it in code. In JSON write \\\\:tone. A malformed notation is refused with the correct form.",
);

const CARD_RULES = lines(
  "Cards:",
  "- A card is {key, title?, parts[]}. One topic per card. The first card gives the premise (what this is about and how things stand now) and then what the problem is.",
  "- Parts: text (Markdown body), diff (file and diff), mermaid (diagram), image (images with an image_id from image_upload_create, or a source_url), quantity (bars), map (place or directions). Parts have no title; put it on the card.",
  "- A diagram or numbers complement the text and do not replace it. Do not put secrets or personal data in an image.",
  `- Diff: show the whole of what changes with + and - lines, and put each file or interface in one diff part. Put a changed line directly below the removed line, one by one. At most ${CARD_LIMITS.count} cards (actions: ${ACTION_CARD_LIMITS.max}) and a card taller than ${CARD_HEIGHT.max} screens is refused; split by topic when it is too big.`,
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
  "List what is not settled yet in this session: requests to the user (work and reports), actions waiting for the user's answer, and deferrals, with the card bodies.",
  "With include_decided, list every action and request including settled ones, with timestamps, choices, decisions and comments but without card bodies; use item_get for a body. Settled deferrals are not returned.",
  "With sessions, read other sessions instead of the current one. Give each full session id; a truncated id cannot be resolved.",
  "Read-only.",
);

export const ITEM_GET_DESCRIPTION = lines(
  "Read everything about one action or request by its number (N3): cards, choices, the decision history and comments. Works for settled items and items moved to a deferral too.",
  "Use it to read what the user answered or commented, and to read the cards of an item before re-submitting it. Numbers are shared by actions and requests. If a number is both an action and a request (old data), both are returned.",
  "Deferrals (D numbers) are not read here; item_list shows them.",
  "Read-only.",
);

export const ACTION_CREATE_DESCRIPTION = lines(
  "Register one action: something you will do that needs the user's approval, shown on the user's screen as cards with buttons. It also re-submits an action (replaces) and brings a deferral back (resumes). Register everything you can submit now in one turn.",
  "Fill title, question, choices, cards, ok_forecast, need_forecast, on_ok and on_ng. The cards carry the reasons and the evidence for the decision. Every text value is shown to the user, so write it in the language the user writes in.",
  `- A new action needs choices (2 to 4 buttons) and at least one card. At most ${PENDING_LIMITS.max} actions can be pending in a session. After ${STALE_TURNS} turns without a decision the hook reminds you.`,
  "- Usual choices: ok (approved), a send-back choice (kind withdrawn, reason sent_back), a no choice (kind withdrawn, reason rejected). Mark at most one recommended.",
  "- ok_forecast is how likely the user answers ok; need_forecast is how likely it is that asking is needed at all. Use low need only when the answer is obvious without asking.",
  "- terms adds glossary entries in the same write for words the user may not know; call term_list with those words first.",
  NOTATION,
  CARD_RULES,
  REPLACE_RULES,
  RESULT_NOTE,
);

export const REQUEST_CREATE_DESCRIPTION = lines(
  "Register one request: something the user does outside the conversation (type work), or findings and finished work for the user to read and confirm (type report). Use an action instead when you do the work and the user only approves.",
  "Cards give the steps (including the branch points on the screen they will see, the URL to open, why it is needed and the evidence) and what to send back. A reply comes back as a comment on the request.",
  "- A report needs choices every time; the usual pair is a completed choice (understood) and a withdrawn choice with reason sent_back (unclear). If the user sends a report back as unclear, rewrite it and re-submit with replaces.",
  "- A work request may omit choices; then the screen shows a done button. With choices, the pressed choice is the decision as is. A choice has kind completed (default) or withdrawn (with reason).",
  "- Never ask the user for a secret in a comment; say where to put it.",
  "- cards may be omitted when there is none. Everything else about cards, notation, terms and replaces is the same as action_create.",
  NOTATION,
  CARD_RULES,
  REPLACE_RULES,
  RESULT_NOTE,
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
  "- edit: needs id and body. Replaces the text of one explanation; the word does not change. A deleted explanation cannot be edited; restore it first.",
  "- delete: needs id. Deletes one explanation (a wrongly added or unneeded one). The word cannot be used here.",
  "- restore: needs id. Brings a deleted explanation back with the same id.",
  "Write a body as a short text for a reader who does not know the word, only as much as is needed to keep reading the card. :tone and :icon notation works as in a text part.",
);

export const IMAGE_UPLOAD_CREATE_DESCRIPTION = lines(
  "Get a one-time URL to upload an image file for a card, because this server cannot read your files. Give the content type and the exact size in bytes of the file.",
  "The result has the image_id, the URL and a curl command; run it with the path of the file. The URL works once and expires after a few minutes. Then put the image_id in an image part of action_create or request_create in this session; an image_id from another session is refused.",
  `Supported types: ${IMAGE_TYPES.join(", ")}, at most ${IMAGE_LIMITS.bytes} bytes. Do not upload secrets or personal data. For an image on the web, use source_url instead.`,
  "Nothing is recorded until you register the card.",
);
