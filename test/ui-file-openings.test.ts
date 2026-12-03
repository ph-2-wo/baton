import { describe, expect, it } from "vitest";
import type { FileOpener } from "../apps/ui/src/bindings";
import { handleRequest } from "../apps/ui/src/ui";
import type { FileOpenWay } from "../shared/file-path";
import { NOW, S, UI_ORIGIN, allow, setup, text } from "./helpers";

function fakeOpener(files: readonly string[]) {
  const opened: { path: string; how: FileOpenWay }[] = [];
  const opener: FileOpener = {
    os: "mac",
    open: (path, how) => {
      if (!files.includes(path)) {
        return Promise.resolve("missing");
      }
      opened.push({ path, how });
      return Promise.resolve("opened");
    },
  };
  return { opener, opened };
}

const CARD_FILE = "/home/u/a.ts";
const ON_OK_FILE = "/home/u/b.ts";

async function seededWithLinks(place = "local") {
  const t = setup();
  await t.agent.turn({ workspace: "o/r", agent: "claude-code", place });
  await t.register("ファイルを見る", {
    cards: [text("why", `[a.ts](${CARD_FILE}:3) を直す。`)],
    on_ok: `[b.ts](file://${ON_OK_FILE}) も直す`,
  });
  return t;
}

async function post(
  t: ReturnType<typeof setup>,
  opener: FileOpener | undefined,
  body: unknown,
  init: { session?: string; origin?: string | null } = {},
) {
  const origin = init.origin === undefined ? UI_ORIGIN : init.origin;
  const res = await handleRequest(
    new Request(`${UI_ORIGIN}/sessions/${init.session ?? S}/file-openings`, {
      method: "POST",
      headers: origin === null ? {} : { origin },
      body: JSON.stringify(body),
    }),
    { ...t.env(), ...(opener ? { FILE_OPENER: opener } : {}) },
    allow,
    () => NOW,
  );
  const raw = await res.text();
  return {
    status: res.status,
    error:
      raw === "" ? undefined : (JSON.parse(raw) as { error: string }).error,
  };
}

describe("file openings", () => {
  it("opens a path linked from a card or from on_ok of the session", async () => {
    const t = await seededWithLinks();
    const { opener, opened } = fakeOpener([CARD_FILE, ON_OK_FILE]);
    expect(await post(t, opener, { path: CARD_FILE, how: "reveal" })).toEqual({
      status: 204,
      error: undefined,
    });
    expect(await post(t, opener, { path: ON_OK_FILE, how: "open" })).toEqual({
      status: 204,
      error: undefined,
    });
    expect(opened).toEqual([
      { path: CARD_FILE, how: "reveal" },
      { path: ON_OK_FILE, how: "open" },
    ]);
  });

  it("refuses a path the cards of the session do not link to, and opens nothing", async () => {
    const t = await seededWithLinks();
    const { opener, opened } = fakeOpener(["/etc/hosts", CARD_FILE]);
    expect(await post(t, opener, { path: "/etc/hosts", how: "open" })).toEqual({
      status: 403,
      error: "file_not_linked",
    });
    expect(opened).toEqual([]);
  });

  it("refuses a path linked from the cards of a session that does not run on the user's computer", async () => {
    const t = await seededWithLinks("cloud");
    const { opener, opened } = fakeOpener([CARD_FILE]);
    expect(await post(t, opener, { path: CARD_FILE, how: "open" })).toEqual({
      status: 403,
      error: "file_not_linked",
    });
    expect(opened).toEqual([]);
  });

  it("answers file_not_found when nothing is at the linked path", async () => {
    const t = await seededWithLinks();
    const { opener } = fakeOpener([]);
    expect(await post(t, opener, { path: CARD_FILE, how: "open" })).toEqual({
      status: 404,
      error: "file_not_found",
    });
  });

  it("has no route where the runtime gives no file opener", async () => {
    const t = await seededWithLinks();
    expect(await post(t, undefined, { path: CARD_FILE, how: "open" })).toEqual({
      status: 404,
      error: "route_not_found",
    });
  });

  it("answers session_not_found for a session that does not exist", async () => {
    const t = await seededWithLinks();
    const { opener } = fakeOpener([CARD_FILE]);
    expect(
      await post(
        t,
        opener,
        { path: CARD_FILE, how: "open" },
        { session: "nope" },
      ),
    ).toEqual({ status: 404, error: "session_not_found" });
  });

  it("refuses a request without the Origin of the page or with another one", async () => {
    const t = await seededWithLinks();
    const { opener, opened } = fakeOpener([CARD_FILE]);
    const body = { path: CARD_FILE, how: "open" };
    for (const origin of [null, "http://evil.test"]) {
      expect(await post(t, opener, body, { origin })).toEqual({
        status: 403,
        error: "forbidden_origin",
      });
    }
    expect(opened).toEqual([]);
  });

  it("refuses a way of opening it does not know", async () => {
    const t = await seededWithLinks();
    const { opener } = fakeOpener([CARD_FILE]);
    expect(await post(t, opener, { path: CARD_FILE, how: "run" })).toEqual({
      status: 400,
      error: "invalid_value",
    });
  });

  it("names the OS of the file opener in a meta of the page", async () => {
    const t = await seededWithLinks();
    const { opener } = fakeOpener([]);
    const res = await handleRequest(
      new Request(`${UI_ORIGIN}/sessions/${S}`),
      { ...t.env(), FILE_OPENER: opener },
      allow,
      () => NOW,
    );
    expect(await res.text()).toContain(
      '<meta name="file-opener" content="mac">',
    );
  });
});
