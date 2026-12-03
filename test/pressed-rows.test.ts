import { afterEach, describe, expect, it } from "vitest";
import {
  countHide,
  forgetPressed,
  pressedRows,
  pressRow,
} from "../apps/ui/client/src/leaves";

const S = "s1";
const pressed = () => [...pressedRows(S, "open")];

afterEach(() => {
  forgetPressed(S, "open");
});

describe("pressRow, when presses on one row fail", () => {
  it("keeps the row when an earlier press fails after a later press", () => {
    const failFirst = pressRow(S, "open", "action", 9);
    pressRow(S, "open", "action", 9);
    failFirst();
    expect(pressed()).toEqual(["action-9"]);
  });

  it("keeps the row when a later press fails after an earlier press", () => {
    pressRow(S, "open", "action", 9);
    const failLast = pressRow(S, "open", "action", 9);
    failLast();
    expect(pressed()).toEqual(["action-9"]);
  });

  it("drops the row when every press on it fails", () => {
    const failFirst = pressRow(S, "open", "request", 5);
    const failLast = pressRow(S, "open", "request", 5);
    failFirst();
    failLast();
    expect(pressed()).toEqual([]);
  });

  it("keeps a press made after the screen was hidden when a press from before fails", () => {
    const failBefore = pressRow(S, "open", "action", 9);
    countHide();
    pressRow(S, "open", "action", 9);
    failBefore();
    expect(pressed()).toEqual(["action-9"]);
  });

  it("keeps the other rows when one row's press fails", () => {
    pressRow(S, "open", "action", 9);
    const fail = pressRow(S, "open", "action", 10);
    fail();
    expect(pressed()).toEqual(["action-9"]);
  });
});
