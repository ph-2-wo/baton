// ここに置くのは、JSON Schema では書けない決まりで、ツールのバリデーションだけが断る入力。
// JSON Schema で書けるようになった決まりの入力は、ここから外して mcp-schema-cases.ts の SCHEMA_AND_VALIDATOR に移す。
import {
  UPLOADED_IMAGE,
  AC,
  FIX,
  OK,
  RC,
  action,
  invalid,
  onePart,
  request,
  textCard,
  type Case,
} from "./mcp-schema-cases-base";
import { DIFF_LIMITS } from "../shared/model/limits";

export const VALIDATOR_ONLY: Case[] = [
  invalid("term_list", "a word with a leading space", { terms: [" tone"] }),
  invalid("term_list", "a word with a line break", { terms: ["a\nb"] }),
  invalid(
    AC,
    "a diff over the most lines",
    onePart({
      part: "diff",
      file: "a.ts",
      diff: Array.from({ length: DIFF_LIMITS.lines + 1 }, () => "+x").join(
        "\n",
      ),
    }),
  ),
  invalid(AC, "a title with a line break", action({ title: "a\nb" })),
  invalid(AC, "a new action without choices", action({ choices: undefined })),
  invalid(AC, "a new action without cards", action({ cards: [] })),
  invalid(
    AC,
    "duplicate card keys",
    action({ cards: [textCard("a"), textCard("a")] }),
  ),
  invalid(
    AC,
    "duplicate choice keys",
    action({ choices: [OK, { ...FIX, key: "ok" }] }),
  ),
  invalid(
    AC,
    "two recommended choices",
    action({
      choices: [
        { ...OK, recommended: true },
        { ...FIX, recommended: true },
      ],
    }),
  ),
  invalid(AC, "order without replaces", action({ order: ["a"] })),
  invalid(
    AC,
    "a malformed notation",
    onePart({ part: "text", body: ":tone[x]{loud}" }),
  ),
  invalid(
    AC,
    "an image with both image_id and source_url",
    onePart({
      part: "image",
      images: [
        { image_id: UPLOADED_IMAGE, source_url: "https://example.com/a.png" },
      ],
    }),
  ),
  invalid(
    AC,
    "an image with neither image_id nor source_url",
    onePart({ part: "image", images: [{ caption: "c" }] }),
  ),
  invalid(RC, "a report without choices", request({ type: "report" })),
  invalid("item_settle", "approved with a note", {
    item: "N1",
    outcome: "approved",
    note: "n",
  }),
  invalid("item_settle", "partially approved without a note", {
    item: "N1",
    outcome: "partially_approved",
  }),
  invalid("item_settle", "withdrawn without a reason", {
    item: "N1",
    outcome: "withdrawn",
  }),
  invalid("item_settle", "deferred without revisit_when", {
    item: "N1",
    outcome: "deferred",
  }),
  invalid("item_settle", "a deferral approved", {
    item: "D1",
    outcome: "approved",
  }),
  invalid("term_write", "add without a body", { method: "add", term: "t" }),
  invalid("term_write", "edit without an id", { method: "edit", body: "b" }),
  invalid("term_write", "delete with a body", {
    method: "delete",
    id: 1,
    body: "b",
  }),
];
