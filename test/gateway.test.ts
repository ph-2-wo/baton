// fetch を本物の handleRequest に向けるのは、api.ts が送る URL・method・body が handleRequest とずれたら落ちるようにするため。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteComment,
  deleteCommentTemplate,
  deleteTermBody,
  forgetBodies,
  loadEarlierVersions,
  loadScreen,
  NetworkError,
  patchComment,
  patchCommentTemplate,
  postComment,
  postCommentTemplate,
  putChoice,
  putDone,
  restoreTermBody,
  SendError,
} from "../apps/ui/client/src/api";
import { itemAt } from "../shared/diff";
import { handleRequest } from "../apps/ui/src/ui";
import { NOW, S, UI_ORIGIN, allow, setup, text } from "./helpers";

let t: ReturnType<typeof setup>;

beforeEach(() => {
  t = setup();
  // new URL の基準に UI_ORIGIN を渡すのは、api.ts が相対の URL で fetch を呼ぶため。
  // GET 以外で headers に origin を足すのは、ブラウザの fetch が GET と HEAD 以外のリクエストに Origin ヘッダーを付けるため。
  vi.stubGlobal("fetch", (input: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    if ((init?.method ?? "GET") !== "GET") {
      headers.set("origin", UI_ORIGIN);
    }
    return handleRequest(
      new Request(new URL(input, UI_ORIGIN), { ...init, headers }),
      t.env(),
      allow,
      () => NOW,
    );
  });
});

// テストごとに表を作り直し、data_versions の番号も 1 から振り直すので、前のテストの ETag と本文を忘れる。
afterEach(() => {
  vi.unstubAllGlobals();
  forgetBodies();
});

async function seedAction() {
  await t.turn();
  await t.register("差分を見る", {
    cards: [text("why", "理由", "なぜ")],
    choices: [
      { key: "go", label: "進める", kind: "approved" },
      { key: "back", label: "直す", kind: "withdrawn", reason: "sent_back" },
    ],
  });
}

async function seedRequest(withChoices = false) {
  await t.turn();
  await t.registerRequest(
    "画面を見て",
    withChoices
      ? {
          choices: [
            { key: "go", label: "続ける" },
            { key: "stop", label: "やめる" },
          ],
        }
      : {},
  );
}

const openActionComments = async () =>
  itemAt((await loadScreen(S, "open")).actions, 0).chain_comments;

describe("gateway: 一覧", () => {
  it("loadScreen は、scope を渡すと、そのスコープの一覧を返す", async () => {
    await seedAction();
    await t.register("二つめ");
    await t.agent.approve(2, {});
    expect((await loadScreen(S, "open")).actions.map((a) => a.seq)).toEqual([
      1,
    ]);
    expect((await loadScreen(S, "all")).actions.map((a) => a.seq)).toEqual([
      1, 2,
    ]);
  });

  it("loadScreen は、変わっていなければ 304 を受けて前と同じ中身を返し、変わったら新しい中身を返す", async () => {
    await seedAction();
    const statuses: number[] = [];
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      const res = await real(input, init);
      statuses.push(res.status);
      return res;
    });
    const first = await loadScreen(S, "open");
    expect(await loadScreen(S, "open")).toEqual(first);
    await t.register("二つめ");
    const changed = await loadScreen(S, "open");
    expect(changed.actions.map((a) => a.seq)).toEqual([1, 2]);
    expect(statuses).toEqual([200, 304, 200]);
  });

  it("loadScreen は、無いセッションを読むと、SendError で状態コードと画面の口の文言が分かる", async () => {
    await expect(loadScreen("none", "open")).rejects.toBeInstanceOf(SendError);
    await expect(loadScreen("none", "open")).rejects.toMatchObject({
      status: 404,
      code: "session_not_found",
      message: "session not found; start a turn first",
    });
  });
});

describe("gateway: 一覧の読み込みの時間切れ", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // vi.useFakeTimers が差し替えるものに AbortSignal.timeout は無いので、同じ振る舞いを setTimeout で作る。
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => {
        controller.abort(new DOMException("signal timed out", "TimeoutError"));
      }, ms);
      return controller.signal;
    });
    // signal が abort されたら signal.reason で reject するのは、本物の fetch と同じにするため。
    vi.stubGlobal(
      "fetch",
      (_input: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          signal?.addEventListener("abort", () => {
            reject(signal.reason as Error);
          });
        }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("loadScreen は、返らない読み込みを、15 秒で時間切れの失敗にする", async () => {
    // await せずに outcome に残すのは、時間を進めた後に、loadScreen の Promise がまだ settled でないことを読むため。
    let outcome: unknown = "pending";
    void (async () => {
      try {
        await loadScreen(S, "open");
        outcome = "resolved";
      } catch (error) {
        outcome = error;
      }
    })();
    await vi.advanceTimersByTimeAsync(14_999);
    expect(outcome).toBe("pending");
    await vi.advanceTimersByTimeAsync(1);
    expect(outcome).toBeInstanceOf(NetworkError);
    expect(outcome).toMatchObject({ cause: { name: "TimeoutError" } });
  });
});

describe("gateway: 失敗の console への出方", () => {
  let error: ReturnType<typeof vi.spyOn>;
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    error = vi.spyOn(console, "error").mockImplementation(() => {
      // テストは error の spy の呼ばれた回数だけを見るので、中身は空にする。
    });
    warn = vi.spyOn(console, "warn").mockImplementation(() => {
      // テストは warn の spy の呼ばれた回数だけを見るので、中身は空にする。
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("通信が失敗したら、NetworkError で失敗し、console.error に、呼び出し1回につき1回だけ出す", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.reject(new TypeError("Failed to fetch")),
    );
    await expect(loadScreen(S, "open")).rejects.toBeInstanceOf(NetworkError);
    expect(error).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it("5xx と、本文が JSON でない応答は、console.error に、呼び出し1回につき1回だけ出す", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response("<html>x</html>", { status: 500 })),
    );
    await expect(loadScreen(S, "open")).rejects.toMatchObject({
      status: 500,
      code: undefined,
    });
    expect(error).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it("種類（code）の付いた 4xx は、console.warn に、呼び出し1回につき1回だけ出し、console.error には出さない", async () => {
    await expect(loadScreen("none", "open")).rejects.toMatchObject({
      status: 404,
      code: "session_not_found",
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(error).not.toHaveBeenCalled();
  });
});

describe("gateway: 選択", () => {
  it("putChoice は、キーで押すと、一覧のそのアクションの選択になり、null で外れる", async () => {
    await seedAction();
    const pressed = await putChoice(S, 1, "go");
    expect(pressed.current).toMatchObject({ actor: "user", choice_key: "go" });
    expect(
      itemAt((await loadScreen(S, "all")).actions, 0).current,
    ).toMatchObject({ actor: "user", choice_key: "go" });
    await putChoice(S, 1, null);
    expect(
      itemAt((await loadScreen(S, "all")).actions, 0).current,
    ).toMatchObject({ actor: "user", choice_key: null });
  });
});

describe("gateway: 依頼の完了", () => {
  it("putDone は、done を渡すと、依頼が完了になり、false で戻る", async () => {
    await seedRequest();
    await putDone(S, 1, true);
    expect(
      itemAt((await loadScreen(S, "all")).requests, 0).current,
    ).toMatchObject({ actor: "user", kind: "completed" });
    await putDone(S, 1, false);
    expect(
      itemAt((await loadScreen(S, "all")).requests, 0).current,
    ).toMatchObject({ actor: "user", kind: null });
  });

  it("putDone は、選択肢のキーを渡すと、押したキーが一覧に出る", async () => {
    await seedRequest(true);
    await putDone(S, 1, true, "go");
    expect(
      itemAt((await loadScreen(S, "all")).requests, 0).current,
    ).toMatchObject({ kind: "completed", choice_key: "go" });
  });
});

describe("gateway: 前のバージョン", () => {
  it("loadEarlierVersions は、アクションを指すと、そのアクションより前のバージョンを返す", async () => {
    await seedAction();
    await t.register("差分を見る", {
      replaces: { seq: 1, reason: "sent_back" },
    });
    expect(
      (await loadEarlierVersions(S, "action", 2)).versions.map((v) => v.seq),
    ).toEqual([1]);
  });

  it("loadEarlierVersions は、依頼を指すと、その依頼より前のバージョンを返す", async () => {
    await seedRequest();
    await t.registerRequest("画面を見て", {
      replaces: { seq: 1, reason: "sent_back" },
    });
    expect(
      (await loadEarlierVersions(S, "request", 2)).versions.map((v) => v.seq),
    ).toEqual([1]);
  });
});

describe("gateway: コメント", () => {
  it("postComment は、アクションに足すと、一覧のそのアクションに出て、cardId を渡すとそのカードに付く", async () => {
    await seedAction();
    const whole = await postComment(S, "action", 1, "全体へ", null);
    const onCard = await postComment(S, "action", 1, "カードへ", 1);
    expect(whole).toMatchObject({ text: "全体へ", card_id: null });
    expect(onCard).toMatchObject({ text: "カードへ", card_id: 1 });
    expect(
      (await openActionComments()).map((c) => [
        c.comment_id,
        c.text,
        c.card_id,
      ]),
    ).toEqual([
      [whole.comment_id, "全体へ", null],
      [onCard.comment_id, "カードへ", 1],
    ]);
  });

  it("postComment は、依頼に足すと、一覧のその依頼に出て、アクションには混ざらない", async () => {
    await seedAction();
    await t.registerRequest("画面を見て");
    const c = await postComment(S, "request", 2, "依頼へ", null);
    const screen = await loadScreen(S, "open");
    expect(
      itemAt(screen.requests, 0).chain_comments.map((x) => x.comment_id),
    ).toEqual([c.comment_id]);
    expect(itemAt(screen.actions, 0).chain_comments).toEqual([]);
  });

  it("patchComment は、コメントを直すと、一覧の文が変わる", async () => {
    await seedAction();
    const c = await postComment(S, "action", 1, "元", null);
    await patchComment(S, c.comment_id, "直した");
    expect((await openActionComments()).map((x) => x.text)).toEqual(["直した"]);
  });

  it("deleteComment は、コメントを消すと、一覧から消える", async () => {
    await seedAction();
    const keep = await postComment(S, "action", 1, "残す", null);
    const gone = await postComment(S, "action", 1, "消す", null);
    await deleteComment(S, gone.comment_id);
    expect((await openActionComments()).map((x) => x.comment_id)).toEqual([
      keep.comment_id,
    ]);
  });

  it("patchComment と deleteComment は、無いコメントを指すと、SendError で 404 と画面の口の文言が分かる", async () => {
    await seedAction();
    const notFound = {
      status: 404,
      code: "comment_not_found",
      message: "comment not found or already deleted",
    };
    await expect(patchComment(S, 999_999, "x")).rejects.toBeInstanceOf(
      SendError,
    );
    await expect(patchComment(S, 999_999, "x")).rejects.toMatchObject(notFound);
    await expect(deleteComment(S, 999_999)).rejects.toMatchObject(notFound);
  });
});

describe("gateway: 用語集の説明", () => {
  const registerTerm = async (term: string, body: string) => {
    const r = await t.agent.addTerm({ term, body });
    return r.body.id as number;
  };
  const shownTerms = async () =>
    (await loadScreen(S, "open")).terms.map((x) => x.term);

  it("deleteTermBody は、説明を消すと、一覧の用語から消える", async () => {
    await seedAction();
    const id = await registerTerm("tone", "意味を表す語");
    await registerTerm("key", "注目の語");
    const r = await deleteTermBody(S, id);
    expect(r).toMatchObject({ id, term: "tone", deleted_at: NOW });
    expect(await shownTerms()).toEqual(["key"]);
  });

  it("restoreTermBody は、消した説明を戻すと、一覧の用語に同じ id で戻る", async () => {
    await seedAction();
    const id = await registerTerm("tone", "意味を表す語");
    await deleteTermBody(S, id);
    expect(await restoreTermBody(S, id)).toEqual({ id, term: "tone" });
    expect(await shownTerms()).toEqual(["tone"]);
  });
});

describe("gateway: コメントの定型文", () => {
  const shown = async () =>
    (await loadScreen(S, "open")).comment_templates.map((x) => x.body);

  it("postCommentTemplate は、定型文を作ると、一覧の定型文に作った順で出る", async () => {
    await seedAction();
    const first = await postCommentTemplate(S, "一つ目");
    await postCommentTemplate(S, "二つ目");
    expect(first).toEqual({ id: expect.any(Number), body: "一つ目" });
    expect(await shown()).toEqual(["一つ目", "二つ目"]);
  });

  it("patchCommentTemplate は、定型文を直すと、一覧の本文が変わる", async () => {
    await seedAction();
    const { id } = await postCommentTemplate(S, "元");
    await patchCommentTemplate(S, id, "直した");
    expect(await shown()).toEqual(["直した"]);
  });

  it("deleteCommentTemplate は、定型文を消すと、一覧から消える", async () => {
    await seedAction();
    const keep = await postCommentTemplate(S, "残す");
    const gone = await postCommentTemplate(S, "消す");
    await deleteCommentTemplate(S, gone.id);
    expect((await loadScreen(S, "open")).comment_templates).toEqual([keep]);
  });

  it("patchCommentTemplate は、無い定型文を指すと、SendError で 404 と画面の口の文言が分かる", async () => {
    await seedAction();
    await expect(patchCommentTemplate(S, 999_999, "x")).rejects.toBeInstanceOf(
      SendError,
    );
    await expect(patchCommentTemplate(S, 999_999, "x")).rejects.toMatchObject({
      status: 404,
      code: "comment_template_not_found",
      message: "comment template not found or already deleted",
    });
  });
});
