import { IMAGE_LIMITS, TERM_LIMITS } from "../shared/model/limits";
import { chars, invalid, valid, type Case } from "./mcp-schema-cases-base";

export const OTHER_CASES: Case[] = [
  valid("deferral_create", "a deferral", { title: "t", revisit_when: "w" }),
  invalid("deferral_create", "without revisit_when", { title: "t" }),
  invalid("deferral_create", "an empty title", {
    title: "",
    revisit_when: "w",
  }),
  invalid("deferral_create", "an unknown field", {
    title: "t",
    revisit_when: "w",
    note: "n",
  }),
  valid("item_list", "no fields", { include_decided: false, fields: [] }),
  valid("item_list", "every field", {
    include_decided: true,
    fields: [
      "question",
      "choices",
      "cards",
      "ok_forecast",
      "need_forecast",
      "on_ok",
      "on_ng",
      "revisit_when",
      "decisions",
      "comments",
      "messages",
    ],
  }),
  invalid("item_list", "no input", {}),
  invalid("item_list", "without fields", { include_decided: true }),
  invalid("item_list", "without include_decided", { fields: ["comments"] }),
  invalid("item_list", "an unknown field name", {
    include_decided: true,
    fields: ["comments", "title"],
  }),
  invalid("item_list", "fields as a string", {
    include_decided: true,
    fields: "comments",
  }),
  invalid("item_list", "include_decided as a string", {
    include_decided: "yes",
    fields: [],
  }),
  valid("item_list", "another session", {
    include_decided: true,
    fields: [],
    sessions: ["session_01abc", "cse_02def"],
  }),
  invalid("item_list", "no sessions in the list", {
    include_decided: true,
    fields: [],
    sessions: [],
  }),
  invalid("item_list", "too many sessions", {
    include_decided: true,
    fields: [],
    sessions: Array.from({ length: 9 }, (_, i) => `cse_${i}`),
  }),
  valid("item_list", "a session id of any form", {
    include_decided: true,
    fields: [],
    sessions: ["abc-1"],
  }),
  invalid("item_list", "an empty session id", {
    include_decided: true,
    fields: [],
    sessions: [""],
  }),
  valid("item_get", "an action number", { item: "N1" }),
  valid("item_get", "a number without N", { item: "1" }),
  valid("item_get", "another session", { item: "N1", sessions: ["cse_02def"] }),
  invalid("item_get", "without item", {}),
  invalid("item_get", "a deferral number", { item: "D1" }),
  invalid("item_get", "an old-style number", { item: "A3" }),
  valid("item_settle", "approved", { item: "N1", outcome: "approved" }),
  valid("item_settle", "partially approved", {
    item: "N1",
    outcome: "partially_approved",
    note: "n",
  }),
  valid("item_settle", "withdrawn a deferral", {
    item: "D1",
    outcome: "withdrawn",
    reason: "unneeded",
  }),
  valid("item_settle", "deferred", {
    item: "N1",
    outcome: "deferred",
    revisit_when: "w",
  }),
  valid("item_settle", "completed with a note", {
    item: "N2",
    outcome: "completed",
    note: "n",
  }),
  invalid("item_settle", "unknown outcome", { item: "N1", outcome: "done" }),
  invalid("item_settle", "not a number", { item: "X", outcome: "approved" }),
  invalid("item_settle", "unknown reason", {
    item: "N1",
    outcome: "withdrawn",
    reason: "bored",
  }),
  invalid("item_settle", "without outcome", { item: "N1" }),
  invalid("item_settle", "an unknown field", {
    item: "N1",
    outcome: "approved",
    partial: true,
  }),
  valid("term_list", "words", { terms: ["tone", "icon"] }),
  valid("term_list", "as many words as one registration", {
    terms: Array.from({ length: TERM_LIMITS.perRegistration }, (_, i) =>
      String(i),
    ),
  }),
  valid("term_list", "a word at the limit", {
    terms: [chars(TERM_LIMITS.termMax)],
  }),
  invalid("term_list", "no input", {}),
  invalid("term_list", "no words", { terms: [] }),
  invalid("term_list", "too many words", {
    terms: Array.from({ length: TERM_LIMITS.perRegistration + 1 }, (_, i) =>
      String(i),
    ),
  }),
  invalid("term_list", "a word over the limit", {
    terms: [chars(TERM_LIMITS.termMax + 1)],
  }),
  invalid("term_list", "an empty word", { terms: [""] }),
  invalid("term_list", "a word that is not a string", { terms: [1] }),
  invalid("term_list", "terms as a string", { terms: "tone" }),
  invalid("term_list", "an unknown field", { terms: ["tone"], x: 1 }),
  valid("example_list", "an action", { kind: "action" }),
  valid("example_list", "a work request", { kind: "work" }),
  valid("example_list", "a report", { kind: "report" }),
  invalid("example_list", "no input", {}),
  invalid("example_list", "a kind that is not one of them", {
    kind: "request",
  }),
  invalid("example_list", "an unknown field", { kind: "action", x: 1 }),
  valid("term_write", "add", { method: "add", term: "tone", body: "b" }),
  valid("term_write", "term at the limit", {
    method: "add",
    term: chars(TERM_LIMITS.termMax),
    body: "b",
  }),
  invalid("term_write", "term over the limit", {
    method: "add",
    term: chars(TERM_LIMITS.termMax + 1),
    body: "b",
  }),
  valid("term_write", "body at the limit", {
    method: "add",
    term: "t",
    body: chars(TERM_LIMITS.bodyMax),
  }),
  invalid("term_write", "body over the limit", {
    method: "add",
    term: "t",
    body: chars(TERM_LIMITS.bodyMax + 1),
  }),
  valid("term_write", "edit", { method: "edit", id: 1, body: "b" }),
  valid("term_write", "delete", { method: "delete", id: 1 }),
  valid("term_write", "restore", { method: "restore", id: 1 }),
  invalid("term_write", "unknown method", { method: "rename", id: 1 }),
  invalid("term_write", "id 0", { method: "delete", id: 0 }),
  invalid("term_write", "without method", { id: 1 }),
  invalid("term_write", "an unknown field", { method: "delete", id: 1, x: 1 }),
  valid("image_upload_create", "a png of 1 byte", {
    content_type: "image/png",
    size: 1,
  }),
  valid("image_upload_create", "a webp at the limit", {
    content_type: "image/webp",
    size: IMAGE_LIMITS.bytes,
  }),
  invalid("image_upload_create", "over the limit", {
    content_type: "image/png",
    size: IMAGE_LIMITS.bytes + 1,
  }),
  invalid("image_upload_create", "size 0", {
    content_type: "image/png",
    size: 0,
  }),
  invalid("image_upload_create", "a size that is not an integer", {
    content_type: "image/png",
    size: 1.5,
  }),
  invalid("image_upload_create", "an svg", {
    content_type: "image/svg+xml",
    size: 10,
  }),
  invalid("image_upload_create", "without size", { content_type: "image/png" }),
  invalid("image_upload_create", "an unknown field", {
    content_type: "image/png",
    size: 10,
    path: "a.png",
  }),
];
