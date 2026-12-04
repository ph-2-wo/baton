import type { CardInput } from "../../../../shared/model/card";
import type { Reason } from "../../../../shared/model/limits";
import type {
  RegisterRequest,
  UserRequestRegistration,
} from "../../../../shared/model/requests";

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

type PartInput = CardInput["parts"][number];

export const EXAMPLE_IMAGE_ID = "0".repeat(32);

const DIFF_PART: PartInput = {
  part: "diff",
  file: "src/items.ts",
  diff: [
    " function saveItem(item) {",
    "-  validate(item.name)",
    "+  validate(item.name, item.tags)",
    " }",
  ].join("\n"),
};

const MERMAID_PART: PartInput = {
  part: "mermaid",
  body: [
    "flowchart TD",
    "  A[Reserve the stock] --> B{Pay}",
    "  B -->|Success| C[Confirm the order]",
    "  B -->|Failure| D[Release the reservation]",
  ].join("\n"),
};

const QUANTITY_PART: PartInput = {
  part: "quantity",
  view: "bars",
  unit: "ms",
  items: [
    { label: "Now (p95)", value: 1200, tone: "problem" },
    { label: "With cache (p95)", value: 180 },
  ],
  marks: [{ label: "Target", value: 300 }],
};

const QUOTE_PART: PartInput = {
  part: "text",
  body: "Old values expire even when nothing is written:\n\n> Entries are evicted after ttl seconds, even when no write happens.\n\n[Cache docs](https://example.com/docs/cache#ttl)",
};

const IMAGE_PART: PartInput = {
  part: "image",
  images: [{ image_id: EXAMPLE_IMAGE_ID, caption: "The list after saving" }],
};

const MAP_PART: PartInput = {
  part: "map",
  mode: "directions",
  origin: "Tokyo Station",
  destination: "Haneda Airport",
};

export interface PartPair {
  show: string;
  avoid: string;
  instead: string;
  part: PartInput;
}

export const PART_PAIRS: PartPair[] = [
  {
    show: "a change to a file or an interface",
    avoid:
      'write "saveItem now validates tags too and saves them" in a text part',
    instead: "use a diff part",
    part: DIFF_PART,
  },
  {
    show: "a procedure, a flow or how things connect",
    avoid:
      'write "reserve the stock, then pay; if the payment fails, release the reservation" in a text part',
    instead: "use a mermaid part",
    part: MERMAID_PART,
  },
  {
    show: "numbers to compare",
    avoid:
      'write "p95 is 1200ms now, 180ms with the cache, and the target is 300ms" in a text part',
    instead: "use a quantity part",
    part: QUANTITY_PART,
  },
  {
    show: "a source that backs what you say",
    avoid: "write only the URL in a text part",
    instead:
      "quote the lines that support your point, then put the link, in one text part",
    part: QUOTE_PART,
  },
  {
    show: "a screen or an output",
    avoid: "describe the screen in a text part",
    instead:
      "use an image part; upload a local file with image_upload_create, or give source_url for an image on the web",
    part: IMAGE_PART,
  },
  {
    show: "a place or a route",
    avoid: "write only the address in a text part",
    instead: "use a map part",
    part: MAP_PART,
  },
];

export const ACTION_CREATE_EXAMPLE: ActionCreateExample = {
  title: "Put a cache in front of the item list",
  question: "Put a cache in front of the list query?",
  choices: [
    { key: "ok", label: "ok", kind: "approved", recommended: true },
    {
      key: "fix",
      label: "Needs changes",
      kind: "withdrawn",
      reason: "sent_back",
    },
  ],
  cards: [
    {
      key: "why",
      title: "The list is slow",
      parts: [
        {
          part: "text",
          body: "The list is 4 times slower than the target. With the cache, it is under the target on staging.",
        },
        QUANTITY_PART,
      ],
    },
    {
      key: "flow",
      title: "How reads and writes flow",
      parts: [
        {
          part: "text",
          body: "A write clears the cache, so a deleted item never shows in the list.",
        },
        {
          part: "mermaid",
          body: [
            "flowchart TD",
            "  R[Read the list] --> C{In the cache?}",
            "  C -->|Yes| A[Return it]",
            "  C -->|No| D[Query the DB]",
            "  D --> S[Put it in the cache] --> A",
            "  W[Write an item] --> X[Clear the cache]",
          ].join("\n"),
        },
      ],
    },
    {
      key: "change",
      title: "What changes",
      parts: [
        {
          part: "text",
          body: "The list reads the cache, and a save clears it.",
        },
        {
          part: "diff",
          file: "src/items.ts",
          diff: [
            " function listItems() {",
            "-  return db.query(LIST)",
            "+  return cache.get(LIST) ?? cache.set(LIST, db.query(LIST))",
            " }",
            " function saveItem(item) {",
            "   db.insert(item)",
            "+  cache.delete(LIST)",
            " }",
          ].join("\n"),
        },
      ],
    },
    {
      key: "ttl",
      title: "Old values expire even when nothing is written",
      parts: [QUOTE_PART],
    },
  ],
  ok_forecast: "high",
  need_forecast: "mid",
  on_ok:
    "Add the cache and the clearing on save as in the diff, then run the tests",
  on_ng: "Leave the query as it is and ask what to change",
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
