import { describe, expect, it } from "vitest";
import { itemAt } from "../shared/diff";
import type { ScreenAction } from "../shared/model/responses";
import {
  decisionRows,
  isSeenVersion,
  laneOpenCount,
  openingPlace,
  requestRows,
  followRow,
  rowIndex,
  urlPlace,
  type Row,
  type Tab,
} from "../apps/ui/client/src/rows";

const EMPTY = { kind: "empty", id: "", item: null } as unknown as Row;
const row = (kind: "action" | "request", id: string, createdAt: string) =>
  ({ kind, id, item: { created_at: createdAt } }) as unknown as Row;

const opened = (lanes: Record<Tab, Row[]>, scope: "open" | "all", url = "") => {
  const o = openingPlace(lanes, scope, new URLSearchParams(url));
  return { tab: o.tab, A: o.at.A, R: o.at.R, fresh: o.fresh };
};
const seenRow = (
  kind: "action" | "request",
  id: string,
  seq: number,
  seenThrough: number | null,
  createdAt = "2026-11-02T10:00:00.000Z",
) =>
  ({
    kind,
    id,
    item: {
      seq,
      chain: [seq],
      seen_through: seenThrough,
      created_at: createdAt,
    },
  }) as unknown as Row;

describe("openingPlace with no place in the URL, in the open scope", () => {
  it("opens the requests tab when a request is newer than every action", () => {
    const lanes = {
      A: [row("action", "A1", "2026-11-02T10:00:00.000Z")],
      R: [
        row("request", "R1", "2026-11-02T09:00:00.000Z"),
        row("request", "R2", "2026-11-02T10:05:00.000Z"),
      ],
    };
    expect(opened(lanes, "open")).toMatchObject({
      tab: "R",
      R: "R1",
      fresh: true,
    });
  });

  it("opens the requests tab when there are only requests", () => {
    expect(
      opened(
        { A: [EMPTY], R: [row("request", "R2", "2026-11-02T10:00:00.000Z")] },
        "open",
      ),
    ).toMatchObject({ tab: "R", R: "R2" });
  });

  it("opens the decisions tab when the newest is an action, and on a tie", () => {
    const lanes = {
      A: [
        row("action", "A1", "2026-11-02T10:00:00.000Z"),
        row("action", "A2", "2026-11-02T10:05:00.000Z"),
      ],
      R: [row("request", "R1", "2026-11-02T10:05:00.000Z")],
    };
    expect(opened(lanes, "open")).toMatchObject({ tab: "A", A: "A1" });
  });

  it("opens the first row of the tab that is not a seen version, and the first row when every row is seen", () => {
    expect(
      opened(
        {
          A: [
            seenRow("action", "A1", 1, 1),
            seenRow("action", "A2", 2, 1),
            seenRow("action", "A3", 3, null),
          ],
          R: [EMPTY],
        },
        "open",
      ),
    ).toMatchObject({ tab: "A", A: "A2" });
    expect(
      opened(
        {
          A: [seenRow("action", "A1", 1, 1), seenRow("action", "A2", 2, 2)],
          R: [EMPTY],
        },
        "open",
      ),
    ).toMatchObject({ tab: "A", A: "A1" });
    expect(
      opened(
        {
          A: [EMPTY],
          R: [
            seenRow("request", "R1", 1, 1),
            seenRow("request", "R2", 2, null),
          ],
        },
        "open",
      ),
    ).toMatchObject({ tab: "R", R: "R2" });
  });

  it("opens the first row of the decisions tab that is not a seen version, whether it is an action or a report", () => {
    expect(
      opened(
        {
          A: [
            seenRow("action", "A1", 1, 1),
            seenRow("request", "R1", 1, null),
            seenRow("action", "A2", 2, null),
          ],
          R: [EMPTY],
        },
        "open",
      ),
    ).toMatchObject({ tab: "A", A: "R1" });
  });

  it("places the other tab at its first row that is not a seen version too, so switching to it opens there", () => {
    const lanes = {
      A: [
        seenRow("action", "A1", 1, 1, "2026-11-02T09:00:00.000Z"),
        seenRow("action", "A2", 2, null, "2026-11-02T09:10:00.000Z"),
        seenRow("action", "A3", 3, null, "2026-11-02T09:20:00.000Z"),
      ],
      R: [seenRow("request", "R1", 1, null, "2026-11-02T10:00:00.000Z")],
    };
    expect(opened(lanes, "open")).toEqual({
      tab: "R",
      A: "A2",
      R: "R1",
      fresh: true,
    });
  });

  it("opens the decisions tab at nothing when there is nothing", () => {
    expect(opened({ A: [EMPTY], R: [EMPTY] }, "open")).toEqual({
      tab: "A",
      A: "",
      R: "",
      fresh: true,
    });
  });
});

describe("openingPlace with no place in the URL, in the all scope (history)", () => {
  it("opens the newest row of the tab with the newest item, whether or not it is a seen version", () => {
    const lanes = {
      A: [
        seenRow("action", "A1", 1, null, "2026-11-02T09:00:00.000Z"),
        seenRow("action", "A2", 2, 2, "2026-11-02T10:00:00.000Z"),
      ],
      R: [seenRow("request", "R1", 1, null, "2026-11-02T09:30:00.000Z")],
    };
    expect(opened(lanes, "all")).toMatchObject({ tab: "A", A: "A2" });
  });

  it("opens the newest request when the requests tab has the newest item", () => {
    const lanes = {
      A: [seenRow("action", "A1", 1, 1, "2026-11-02T09:00:00.000Z")],
      R: [
        seenRow("request", "R1", 1, 1, "2026-11-02T09:30:00.000Z"),
        seenRow("request", "R2", 2, 2, "2026-11-02T10:00:00.000Z"),
      ],
    };
    expect(opened(lanes, "all")).toMatchObject({ tab: "R", R: "R2" });
  });

  it("opens the later row on a tie in time, which is the report in the decisions tab", () => {
    const lanes = {
      A: [
        seenRow("action", "A1", 1, 1, "2026-11-02T10:00:00.000Z"),
        seenRow("request", "R1", 1, 1, "2026-11-02T10:00:00.000Z"),
      ],
      R: [EMPTY],
    };
    expect(opened(lanes, "all")).toMatchObject({ tab: "A", A: "R1" });
  });

  it("places the other tab at its newest row too, not at its oldest", () => {
    const lanes = {
      A: [
        seenRow("action", "A1", 1, 1, "2026-11-02T09:00:00.000Z"),
        seenRow("action", "A2", 2, 2, "2026-11-02T09:30:00.000Z"),
      ],
      R: [
        seenRow("request", "R1", 1, 1, "2026-11-02T09:40:00.000Z"),
        seenRow("request", "R2", 2, 2, "2026-11-02T10:00:00.000Z"),
      ],
    };
    expect(opened(lanes, "all")).toEqual({
      tab: "R",
      A: "A2",
      R: "R2",
      fresh: true,
    });
  });

  it("opens the decisions tab at nothing when there is nothing", () => {
    expect(opened({ A: [EMPTY], R: [EMPTY] }, "all")).toEqual({
      tab: "A",
      A: "",
      R: "",
      fresh: true,
    });
  });
});

describe("openingPlace with a place in the URL", () => {
  const placed = (
    kind: "action" | "request",
    seq: number,
    seenThrough: number | null,
    createdAt: string,
  ) =>
    ({
      ...seenRow(kind, `${kind}-${String(seq)}`, seq, seenThrough, createdAt),
      label: `N${String(seq)}`,
    }) as unknown as Row;
  const lanes = {
    A: [
      placed("action", 1, 1, "2026-11-02T09:00:00.000Z"),
      placed("action", 2, null, "2026-11-02T09:10:00.000Z"),
      placed("action", 3, null, "2026-11-02T09:20:00.000Z"),
    ],
    R: [
      placed("request", 4, 4, "2026-11-02T09:30:00.000Z"),
      placed("request", 5, null, "2026-11-02T09:40:00.000Z"),
    ],
  };

  it("opens the tab and the row in the URL over the newest, and places the other tab at its own opening row", () => {
    expect(opened(lanes, "open", "at=N3")).toEqual({
      tab: "A",
      A: "action-3",
      R: "request-5",
      fresh: false,
    });
    expect(opened(lanes, "open", "tab=requests&at=N4")).toEqual({
      tab: "R",
      A: "action-2",
      R: "request-4",
      fresh: false,
    });
  });

  it("opens the tab in the URL at its opening row when the URL has no row", () => {
    expect(opened(lanes, "open", "tab=requests")).toEqual({
      tab: "R",
      A: "action-2",
      R: "request-5",
      fresh: false,
    });
  });

  it("opens the first row of the tab when the row in the URL is no longer in it", () => {
    expect(opened(lanes, "open", "at=N9")).toMatchObject({
      tab: "A",
      A: "action-1",
    });
  });

  const shared = {
    A: [
      placed("action", 1, null, "2026-11-02T09:00:00.000Z"),
      placed("request", 1, null, "2026-11-02T09:10:00.000Z"),
    ],
    R: [EMPTY],
  };

  it("opens the row of the kind in the URL when two rows of the tab have the number, and the first of them without a kind", () => {
    expect(opened(shared, "open", "at=N1&kind=request")).toMatchObject({
      A: "request-1",
    });
    expect(opened(shared, "open", "at=N1&kind=action")).toMatchObject({
      A: "action-1",
    });
    expect(opened(shared, "open", "at=N1")).toMatchObject({ A: "action-1" });
  });

  it("writes the kind into the URL only when another row of the tab has the same number, so the URL comes back to the same row", () => {
    expect(urlPlace(lanes.A, "action-3")).toEqual({ at: "N3", kind: null });
    expect(urlPlace(shared.A, "request-1")).toEqual({
      at: "N1",
      kind: "request",
    });
    expect(urlPlace(shared.A, "action-1")).toEqual({
      at: "N1",
      kind: "action",
    });
    expect(urlPlace([EMPTY], "")).toEqual({ at: "", kind: null });
    for (const id of ["action-1", "request-1"]) {
      const { at, kind } = urlPlace(shared.A, id);
      expect(opened(shared, "open", `at=${at}&kind=${kind ?? ""}`).A).toBe(id);
    }
  });
});

const moved = (before: string[], after: string[], id: string) => {
  const rows = (ids: string[]) =>
    ids.length ? ids.map((i) => row("action", i, "")) : [EMPTY];
  const to = rows(after);
  return itemAt(to, rowIndex(to, followRow(rows(before), to, id))).id;
};

describe("followRow and rowIndex, when the rows are read again", () => {
  it("stays on the same row when it is still there, even if rows before it went away", () => {
    expect(moved(["A1", "A2", "A3", "A4"], ["A3", "A4"], "A3")).toBe("A3");
  });

  it("moves to the row that was after it when it went away", () => {
    expect(
      moved(["A1", "A2", "A3", "A4", "A5"], ["A2", "A4", "A5"], "A3"),
    ).toBe("A4");
  });

  it("skips the rows after it that went away too, to the first one still there", () => {
    expect(moved(["A1", "A2", "A3", "A4", "A5"], ["A1", "A5"], "A2")).toBe(
      "A5",
    );
  });

  it("moves to the last row before it that is still there when no row after it is left", () => {
    expect(moved(["A1", "A2", "A3", "A4", "A5"], ["A1", "A2"], "A4")).toBe(
      "A2",
    );
  });

  it("moves to a new row that came in when every row went away", () => {
    expect(moved(["A1", "A2"], ["A3"], "A2")).toBe("A3");
  });

  it("moves to nothing when every row went away and none came in", () => {
    expect(moved(["A1", "A2"], [], "A1")).toBe("");
  });

  it("moves from nothing to the first row when rows come in", () => {
    expect(moved([], ["A1", "A2"], "")).toBe("A1");
  });

  it("goes to the first row for a row it never had", () => {
    expect(moved(["A1", "A2"], ["A1", "A2"], "A9")).toBe("A1");
  });
});

describe("requestRows and decisionRows", () => {
  const at = (i: number) => `2026-11-02T10:0${i}:00.000Z`;
  const data = (types: string[], actions = 0) =>
    ({
      actions: Array.from({ length: actions }, (_, i) => ({
        seq: i + 1,
        title: "t",
        question: null,
        replaces_seq: null,
        cards: [],
        ok_forecast: "ok",
        need_forecast: "need",
        created_at: at(2 * i + 1),
      })),
      requests: types.map((type, i) => ({
        seq: i + 1,
        type,
        title: "t",
        question: null,
        replaces_seq: null,
        cards: [],
        created_at: at(2 * i),
      })),
    }) as unknown as Parameters<typeof requestRows>[0];

  it("puts only work requests in the requests tab", () => {
    expect(
      requestRows(data(["work", "report", "work"])).map((r) => r.id),
    ).toEqual(["request-1", "request-3"]);
  });

  it("shows nothing in the requests tab when there are only reports", () => {
    expect(requestRows(data(["report"])).map((r) => r.kind)).toEqual(["empty"]);
  });

  it("mixes actions and reports in the order they were made, marking a report in the forecast slot", () => {
    const rows = decisionRows(data(["report", "work", "report"], 2));
    expect(rows.map((r) => [r.id, r.forecast?.kind === "report"])).toEqual([
      ["request-1", true],
      ["action-1", false],
      ["action-2", false],
      ["request-3", true],
    ]);
  });

  it("puts an action before a report made at the same time, whatever order they come in", () => {
    const same = {
      actions: [
        {
          seq: 1,
          title: "t",
          question: null,
          replaces_seq: null,
          cards: [],
          ok_forecast: "ok",
          need_forecast: "need",
          created_at: at(0),
        },
      ],
      requests: [
        {
          seq: 1,
          type: "report",
          title: "t",
          question: null,
          replaces_seq: null,
          cards: [],
          created_at: at(0),
        },
      ],
    } as unknown as Parameters<typeof decisionRows>[0];
    expect(decisionRows(same).map((r) => r.id)).toEqual([
      "action-1",
      "request-1",
    ]);
  });

  it("counts only the open items in a tab", () => {
    const item = (kind: string | null, editable = true) => ({
      editable,
      current: kind ? { kind } : null,
    });
    const rows = [
      { kind: "action", item: item(null) },
      { kind: "request", item: item("completed") },
      { kind: "request", item: item(null, false) },
      { kind: "request", item: item(null) },
    ] as unknown as Row[];
    expect(laneOpenCount(rows)).toBe(2);
    expect(laneOpenCount([EMPTY])).toBe(0);
  });

  it("shows the number of an action and of a request, and the number of the one it replaces, as N and the number", () => {
    const d = {
      actions: [{ ...itemAt(data([], 1).actions, 0), seq: 4, replaces_seq: 2 }],
      requests: [
        { ...itemAt(data(["work"]).requests, 0), seq: 3, replaces_seq: null },
      ],
    } as unknown as Parameters<typeof decisionRows>[0];
    expect(
      [...decisionRows(d), ...requestRows(d)].map((r) => [r.label, r.replaces]),
    ).toEqual([
      ["N4", "N2"],
      ["N3", ""],
    ]);
  });

  it("shows nothing in the decisions tab when there is neither an action nor a report", () => {
    expect(decisionRows(data(["work"])).map((r) => r.kind)).toEqual(["empty"]);
  });
});

describe("isSeenVersion", () => {
  it("takes a version as seen when the newest seen version of the chain is it or a later one, and not seen when there is none or it is older", () => {
    const table: [number | null, boolean][] = [
      [null, false],
      [2, false],
      [3, true],
      [4, true],
    ];
    for (const [seenThrough, seen] of table) {
      expect(
        isSeenVersion({
          seq: 3,
          seen_through: seenThrough,
        } as unknown as ScreenAction),
      ).toBe(seen);
    }
  });
});
