import { describe, expect, it } from "vitest";
import type { FileOpener } from "../apps/ui/src/bindings";
import { handleRequest } from "../apps/ui/src/ui";
import type { FileOpenWay } from "../shared/file-path";
import { NOW, S, UI_ORIGIN, allow, setup, text } from "./helpers";

function fakeOpener(
  files: readonly string[],
  unopenable: readonly string[] = [],
  usedWay?: FileOpenWay,
) {
  const opened: { path: string; how: FileOpenWay }[] = [];
  const opener: FileOpener = {
    os: "mac",
    open: (path, how) => {
      if (unopenable.includes(path)) {
        return Promise.resolve("failed");
      }
      if (!files.includes(path)) {
        return Promise.resolve("missing");
      }
      opened.push({ path, how });
      return Promise.resolve(usedWay ?? how);
    },
  };
  return { opener, opened };
}

const CARD_FILE = "/home/u/a.ts";
const ON_OK_FILE = "/home/u/b.ts";

// 社内の hook は、PC のセッションでも place に cloud を送る。
async function seededWithLinks(place = "cloud") {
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
  init: {
    session?: string;
    origin?: string | null;
    onUserComputer?: boolean;
  } = {},
) {
  const origin = init.origin === undefined ? UI_ORIGIN : init.origin;
  const res = await handleRequest(
    new Request(`${UI_ORIGIN}/sessions/${init.session ?? S}/file-openings`, {
      method: "POST",
      headers: origin === null ? {} : { origin },
      body: JSON.stringify(body),
    }),
    {
      ...t.env(),
      ...(init.onUserComputer === false
        ? {}
        : { ON_USER_COMPUTER: true as const }),
      ...(opener ? { FILE_OPENER: opener } : {}),
    },
    allow,
    () => NOW,
  );
  const answer = (await res.json()) as { error?: string; how?: string };
  return { status: res.status, error: answer.error, how: answer.how };
}

describe("file openings", () => {
  it("opens a path linked from a card or from on_ok of the session", async () => {
    const t = await seededWithLinks();
    const { opener, opened } = fakeOpener([CARD_FILE, ON_OK_FILE]);
    expect(await post(t, opener, { path: CARD_FILE, how: "reveal" })).toEqual({
      status: 200,
      how: "reveal",
    });
    expect(await post(t, opener, { path: ON_OK_FILE, how: "open" })).toEqual({
      status: 200,
      how: "open",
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

  it("on a server that does not run on the user's computer, opens a path only for a session whose place is local", async () => {
    const body = { path: CARD_FILE, how: "open" };
    const cloud = await seededWithLinks("cloud");
    const { opener, opened } = fakeOpener([CARD_FILE]);
    expect(await post(cloud, opener, body, { onUserComputer: false })).toEqual({
      status: 403,
      error: "file_not_linked",
    });
    expect(opened).toEqual([]);
    const local = await seededWithLinks("local");
    expect(await post(local, opener, body, { onUserComputer: false })).toEqual({
      status: 200,
      how: "open",
    });
    expect(opened).toEqual([{ path: CARD_FILE, how: "open" }]);
  });

  it("answers the way the file opener used, when it differs from the way asked", async () => {
    const t = await seededWithLinks();
    const { opener, opened } = fakeOpener([CARD_FILE], [], "reveal");
    expect(await post(t, opener, { path: CARD_FILE, how: "open" })).toEqual({
      status: 200,
      how: "reveal",
    });
    expect(opened).toEqual([{ path: CARD_FILE, how: "open" }]);
  });

  it("answers file_open_failed when the command to open the path cannot start", async () => {
    const t = await seededWithLinks();
    const { opener } = fakeOpener([CARD_FILE], [CARD_FILE]);
    expect(await post(t, opener, { path: CARD_FILE, how: "reveal" })).toEqual({
      status: 500,
      error: "file_open_failed",
    });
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

  it("tells the page in metas that it runs on the user's computer and the OS of the file opener", async () => {
    const t = await seededWithLinks();
    const { opener } = fakeOpener([]);
    const res = await handleRequest(
      new Request(`${UI_ORIGIN}/sessions/${S}`),
      { ...t.env(), ON_USER_COMPUTER: true, FILE_OPENER: opener },
      allow,
      () => NOW,
    );
    const page = await res.text();
    expect(page).toContain('<meta name="on-user-computer" content="true">');
    expect(page).toContain('<meta name="file-opener" content="mac">');
  });
});
