import type { CardInput } from "../../../../shared/model/card";
import type { Reason } from "../../../../shared/model/limits";
import type {
  RegisterRequest,
  UserRequestRegistration,
} from "../../../../shared/model/requests";

// ACTION_CREATE_EXAMPLE と REQUEST_CREATE_EXAMPLE は、ツールの description に JSON として入る。
// test/mcp-schema-cases.ts がこの2つを入力の JSON Schema とバリデーターに照らす。
// test/api-mcp.test.ts は、この2つが description に入っていることを確かめる。

type ActionChoiceInput =
  | { key: string; label: string; kind: "approved"; recommended?: boolean }
  | {
      key: string;
      label: string;
      kind: "withdrawn";
      reason: Reason;
      recommended?: boolean;
    };

type RequestChoiceInput =
  | { key: string; label: string; kind?: "completed" }
  | { key: string; label: string; kind: "withdrawn"; reason: Reason };

type ActionCreateExample = Omit<RegisterRequest, "choices" | "cards"> & {
  choices: ActionChoiceInput[];
  cards: CardInput[];
};

type RequestCreateExample = Omit<UserRequestRegistration, "choices"> & {
  choices: RequestChoiceInput[];
};

export const ITEMS_DIFF = [
  " function saveItem(item) {",
  "-  validate(item.name)",
  "+  validate(item.name, item.tags)",
  "-  db.insert(item.name)",
  "+  db.insert(item.name, item.tags)",
  " }",
].join("\n");

export const ACTION_CREATE_EXAMPLE: ActionCreateExample = {
  title: "Add tags to POST /items",
  question: "Add the tags field to the items API and its storage?",
  choices: [
    { key: "ok", label: "ok", kind: "approved", recommended: true },
    {
      key: "fix",
      label: "Needs changes",
      kind: "withdrawn",
      reason: "sent_back",
    },
    {
      key: "no",
      label: "Do not do it",
      kind: "withdrawn",
      reason: "rejected",
    },
  ],
  cards: [
    {
      key: "why",
      title: "Why",
      parts: [
        {
          part: "text",
          body: "Items cannot be grouped today.\n\nThe list screen has to filter by tag, so the API must accept tags and the database must keep them.",
        },
      ],
    },
    {
      key: "items",
      title: "Add tags to the items API",
      parts: [
        {
          part: "text",
          body: "The save function validates and stores the new field.",
        },
        { part: "diff", file: "src/items.ts", diff: ITEMS_DIFF },
      ],
    },
  ],
  ok_forecast: "high",
  need_forecast: "mid",
  on_ok: "Edit saveItem as in the diff, then run the tests",
  on_ng: "Leave items as they are and ask what to change",
};

export const REQUEST_CREATE_EXAMPLE: RequestCreateExample = {
  title: "Add the deploy token to the repository secrets",
  type: "work",
  question: "Can you add the token and tell me when it is in?",
  cards: [
    {
      key: "how",
      title: "Steps",
      parts: [
        {
          part: "text",
          body: "Open the repository settings, then Secrets and variables, then Actions.\n\nAdd a secret named DEPLOY_TOKEN. Its value is the token on the deploy provider's dashboard.",
        },
      ],
    },
    {
      key: "back",
      title: "What to send back",
      parts: [
        {
          part: "text",
          body: "Comment on this request when it is in. Do not paste the token.",
        },
      ],
    },
  ],
  choices: [
    { key: "done", label: "It is in" },
    {
      key: "stuck",
      label: "I cannot find the token",
      kind: "withdrawn",
      reason: "sent_back",
    },
  ],
};
