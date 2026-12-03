// 使うテストは、vi.mock で apps/ui/client/src/api.ts をこれに差し替え、各テストの前に fakeState.server を作り直す。
// api.ts に関数を足したら、ここにも足す（gatewayFake の返り値の型が typeof Api なので、足すまで型検査が落ちる）。
import type {
  Comment,
  DecisionRow,
  RequestDecisionRow,
} from "../../shared/model/actions";
import type { ErrorCode, ScreenTerm } from "../../shared/model/requests";
import type {
  CardHistory,
  CommentTemplate,
  ScreenAction,
  ScreenRequest,
} from "../../shared/model/responses";
import type { SessionSummary } from "../../shared/store/sessions";
import type * as Api from "../../apps/ui/client/src/api";
import type { ItemKind, ScreenPayload } from "../../apps/ui/client/src/api";
import { fakeChanges } from "./changes-fake";
import { HOME, screenSession } from "./gateway-seed";

type FakedFunction =
  | "loadScreen"
  | "loadCardHistory"
  | "putChoice"
  | "putDone"
  | "postComment"
  | "patchComment"
  | "deleteComment"
  | "postCommentTemplate"
  | "patchCommentTemplate"
  | "deleteCommentTemplate"
  | "deleteTermBody"
  | "restoreTermBody"
  | "postFileOpening";

export interface FakeServer {
  place?: string | null;
  openedFiles: Parameters<typeof Api.postFileOpening>[1][];
  actions: ScreenAction[];
  requests: ScreenRequest[];
  // sessionId が HOME でも elsewhere のキーでもない loadScreen は、apps/ui/client/src/api と同じく 404 で失敗する。
  elsewhere: Record<
    string,
    { actions: ScreenAction[]; requests: ScreenRequest[] } | undefined
  >;
  sessions: SessionSummary[];
  terms: ScreenTerm[];
  // commentTemplates は id の順に並べ、deleteCommentTemplate で消したものは、deletedTerms と違って戻す関数が無いので持たない。
  commentTemplates: CommentTemplate[];
  // deletedTerms は deleteTermBody で terms から移したもので、loadScreen は返さず、restoreTermBody で terms に戻る。
  deletedTerms: ScreenTerm[];
  // ここに入れたセッションの loadScreen は、holdLoad の返す関数が呼ばれるまで、FakeServer の値を読む前で待つ。
  gates: Map<string, Promise<undefined>>;
  // ここに入れたセッションの loadScreen は、中身を読んだ後、holdLoadReply の返す関数が呼ばれるまで返さない（保存の前に読んだ中身を、保存の後に返すため）。
  replyGates: Map<string, Promise<undefined>>;
  // キーは historyKey で、入れていないキーの loadCardHistory は、apps/ui/client/src/api と同じく 404 で失敗する。
  histories: Map<string, CardHistory>;
  // ここに入れた関数は、holdWrites の返す関数が呼ばれるまで、保存せず、返す Promise を pending のままにする。
  holds: Map<FakedFunction, Promise<undefined>>;
  // brokenImages の image_id には、imageUrl が、img が読み込めない data URL を返す。
  brokenImages: Set<string>;
  // 画像の image_id ごとの、読み込んだときの大きさ（無ければ 40×30）。
  imageSizes: Map<string, { width: number; height: number }>;
  // ここに入れた関数は、外すまで、本物と同じく SendError（500）で失敗し、何も保存しない。
  failing: Set<FakedFunction>;
  // ここに入れた関数は、外すまで、入れた状態コードと種類の応答（本物の SendError）で失敗し、何も保存しない。
  failingWith: Map<FakedFunction, { status: number; code: ErrorCode }>;
  // ここに入れた関数は、外すまで、apps/ui/client/src/api と同じく NetworkError で失敗し、何も保存しない。
  networkDown: Set<FakedFunction>;
  // ここに入れた関数は、外すまで、API を通らない例外（Error）で失敗し、何も保存しない。
  crashing: Set<FakedFunction>;
  nextCommentId: number;
  nextTemplateId: number;
  // openChanges を呼び、close していない画面。
  // changesDown が false のあいだ、どの画面も繋がっている。
  changeScreens: Set<Api.ChangeEvents>;
  changesDown: boolean;
  // 繋がった回数（繋ぎ直しも数える）。
  changeOpens: number;
  // loadScreen を受けた回数。
  loads: number;
  // false のあいだは、ping に pong を返さない。
  pongs: boolean;
}

interface ServerSeed {
  actions?: ScreenAction[];
  requests?: ScreenRequest[];
  elsewhere?: FakeServer["elsewhere"];
  sessions?: SessionSummary[];
  terms?: ScreenTerm[];
  commentTemplates?: CommentTemplate[];
  brokenImages?: string[];
  imageSizes?: Record<string, { width: number; height: number }>;
}

export const newServer = ({
  actions = [],
  requests = [],
  elsewhere = {},
  sessions = [],
  terms = [],
  commentTemplates = [],
  brokenImages = [],
  imageSizes = {},
}: ServerSeed = {}): FakeServer => ({
  openedFiles: [],
  actions,
  requests,
  elsewhere,
  sessions,
  terms,
  commentTemplates,
  deletedTerms: [],
  gates: new Map(),
  replyGates: new Map(),
  histories: new Map(),
  holds: new Map(),
  brokenImages: new Set(brokenImages),
  imageSizes: new Map(Object.entries(imageSizes)),
  failing: new Set(),
  failingWith: new Map(),
  networkDown: new Set(),
  crashing: new Set(),
  nextCommentId: 1000,
  nextTemplateId: 2000,
  changeScreens: new Set(),
  changesDown: false,
  changeOpens: 0,
  loads: 0,
  pongs: true,
});

export const fakeState: { server: FakeServer } = { server: newServer() };

const findItem = (
  server: FakeServer,
  kind: ItemKind,
  seq: number,
): ScreenAction | ScreenRequest | undefined =>
  kind === "action"
    ? server.actions.find((a) => a.seq === seq)
    : server.requests.find((q) => q.seq === seq);

// 読み戻す相手が前提のデータに無いときは、空や null を返さずに失敗するのは、seq を取り違えたテストが、空の期待値で通ってしまうため。
const seeded = (
  server: FakeServer,
  kind: ItemKind,
  seq: number,
): ScreenAction | ScreenRequest => {
  const item = findItem(server, kind, seq);
  if (item === undefined) {
    throw new Error(`前提のデータに ${kind} ${seq} が無い`);
  }
  return item;
};

export const savedTexts = (server: FakeServer, kind: ItemKind, seq: number) =>
  seeded(server, kind, seq).comments.map((c) => c.text);

export const savedChoice = (server: FakeServer, seq: number) =>
  seeded(server, "action", seq).current?.choice_key ?? null;

export const savedDone = (server: FakeServer, seq: number) => {
  const current = seeded(server, "request", seq).current;
  return { key: current?.choice_key ?? null, kind: current?.kind ?? null };
};

export const savedTemplates = (server: FakeServer) =>
  server.commentTemplates.map((t) => t.body);

export const savedTermIds = (server: FakeServer) =>
  server.terms.map((t) => t.id);
export const deletedTermIds = (server: FakeServer) =>
  server.deletedTerms.map((t) => t.id);

export const holdLoad = (
  server: FakeServer,
  sessionId: string,
): (() => void) => {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  server.gates.set(sessionId, promise);
  return () => {
    resolve(undefined);
  };
};

export const holdLoadReply = (
  server: FakeServer,
  sessionId: string,
): (() => void) => {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  server.replyGates.set(sessionId, promise);
  return () => {
    resolve(undefined);
  };
};

const historyKey = (kind: ItemKind, seq: number) => `${kind}:${seq}`;

export const seedHistory = (
  server: FakeServer,
  kind: ItemKind,
  seq: number,
  history: CardHistory,
) => {
  server.histories.set(historyKey(kind, seq), history);
};

export const holdWrites = (
  server: FakeServer,
  names: readonly FakedFunction[] = [
    "postComment",
    "patchComment",
    "deleteComment",
  ],
): (() => void) => {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  for (const name of names) {
    server.holds.set(name, promise);
  }
  return () => {
    resolve(undefined);
  };
};

export const settleOnServer = (
  server: FakeServer,
  kind: ItemKind,
  seq: number,
) => {
  const target = seeded(server, kind, seq);
  if (target.current !== null) {
    throw new Error(`${kind} ${seq} は前提のデータで決着済み`);
  }
  const row = {
    idx: 1,
    actor: "agent" as const,
    choice_key: null,
    reason: null,
    note: null,
    decided_at: "2026-11-16T12:00:00Z",
    decided_turn: 1,
  };
  if (kind === "action") {
    (target as ScreenAction).current = {
      ...row,
      kind: "approved",
    } satisfies DecisionRow;
  } else {
    (target as ScreenRequest).current = {
      ...row,
      kind: "completed",
    } satisfies RequestDecisionRow;
  }
};

export const gatewayFake = (original: typeof Api): typeof Api => {
  const server = () => fakeState.server;
  // 返す値を structuredClone で複製するのは、apps/ui/client がその値を変えても、FakeServer の値が変わらないようにするため。
  // async にするのは、save の中で found が投げた SendError も、original と同じく rejected の Promise にするため。
  const answer = async <T>(name: FakedFunction, save: () => T): Promise<T> => {
    await server().holds.get(name);
    if (server().failing.has(name)) {
      throw new original.SendError(500, "boom");
    }
    if (server().networkDown.has(name)) {
      throw new original.NetworkError(new TypeError("Failed to fetch"));
    }
    if (server().crashing.has(name)) {
      throw new Error("unexpected");
    }
    const failure = server().failingWith.get(name);
    if (failure !== undefined) {
      throw new original.SendError(failure.status, "failed", failure.code);
    }
    return structuredClone(save());
  };
  // target が undefined の書き込みを、original と同じく 404 で失敗させるのは、黙って成功にすると、seq や id を取り違えたテストが通ってしまうため。
  const found = <T>(
    target: T | undefined,
    what: string,
    code: ErrorCode = "item_not_found",
  ): T => {
    if (target === undefined) {
      throw new original.SendError(404, `${what} not found`, code);
    }
    return target;
  };
  // 404 の文言は、本物と同じ shared/http.ts の comment_template_not_found にする。
  const templateOf = (id: number) => {
    const target = server().commentTemplates.find((t) => t.id === id);
    if (target === undefined) {
      throw new original.SendError(
        404,
        "comment template not found or already deleted",
        "comment_template_not_found",
      );
    }
    return target;
  };
  const ownerOf = (commentId: number) =>
    found(
      [...server().actions, ...server().requests].find((x) =>
        x.comments.some((c) => c.comment_id === commentId),
      ),
      `comment ${commentId}`,
    );
  return {
    SendError: original.SendError,
    NetworkError: original.NetworkError,
    sessionBase: original.sessionBase,
    forgetBodies: original.forgetBodies,
    openChanges: fakeChanges(server),
    // scope が open のときの shown の filter は、shared/store/selection.ts の pendingSelection に合わせる。
    loadScreen: async (sessionId, scope) => {
      server().loads += 1;
      await server().gates.get(sessionId);
      const payload = await answer("loadScreen", (): ScreenPayload => {
        const shown = <T extends { current: { kind: unknown } | null }>(
          items: T[],
        ) =>
          scope === "open"
            ? items.filter((x) => x.current?.kind == null)
            : items;
        const own =
          sessionId === HOME ? server() : server().elsewhere[sessionId];
        if (own === undefined) {
          throw new original.SendError(
            404,
            `session ${sessionId} not found`,
            "session_not_found",
          );
        }
        return {
          ...screenSession,
          place: server().place ?? screenSession.place,
          actions: shown(own.actions),
          requests: shown(own.requests),
          sessions: server().sessions,
          terms: server().terms,
          comment_templates: server().commentTemplates,
        };
      });
      await server().replyGates.get(sessionId);
      return payload;
    },
    loadCardHistory: (_sessionId, kind, seq) =>
      answer("loadCardHistory", () =>
        found(
          server().histories.get(historyKey(kind, seq)),
          `card-history of ${kind} ${seq}`,
          kind === "action" ? "action_not_found" : "user_request_not_found",
        ),
      ),
    imageUrl: (_sessionId, imageId) => {
      if (server().brokenImages.has(imageId)) {
        return "data:image/png;base64,AAAA";
      }
      const { width, height } = server().imageSizes.get(imageId) ?? {
        width: 40,
        height: 30,
      };
      return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`)}`;
    },
    putChoice: (_sessionId, seq, key) =>
      answer("putChoice", () => {
        const target = found(
          server().actions.find((a) => a.seq === seq),
          `action ${seq}`,
        );
        const choice = target.choices.find((c) => c.key === key);
        const current: DecisionRow = {
          idx: 1,
          actor: "user",
          choice_key: key,
          kind: choice?.kind ?? null,
          reason: choice?.reason ?? null,
          note: null,
          decided_at: new Date().toISOString(),
          decided_turn: 1,
        };
        target.current = current;
        return { current };
      }),
    postComment: (_sessionId, kind, seq, text, cardId) =>
      answer("postComment", () => {
        const item = found(findItem(server(), kind, seq), `${kind} ${seq}`);
        const saved: Comment = {
          comment_id: server().nextCommentId++,
          seq,
          card_id: cardId,
          text,
          created_at: new Date().toISOString(),
          updated_at: null,
        };
        item.comments.push(saved);
        return saved;
      }),
    patchComment: (_sessionId, commentId, text) =>
      answer("patchComment", () => {
        const updatedAt = new Date().toISOString();
        const target = found(
          ownerOf(commentId).comments.find((c) => c.comment_id === commentId),
          `comment ${commentId}`,
        );
        Object.assign(target, { text, updated_at: updatedAt });
        return { updated_at: updatedAt };
      }),
    deleteComment: (_sessionId, commentId) =>
      answer("deleteComment", () => {
        const owner = ownerOf(commentId);
        owner.comments = owner.comments.filter(
          (c) => c.comment_id !== commentId,
        );
        return { deleted_at: new Date().toISOString() };
      }),
    postCommentTemplate: (_sessionId, body) =>
      answer("postCommentTemplate", () => {
        const saved: CommentTemplate = { id: server().nextTemplateId++, body };
        server().commentTemplates.push(saved);
        return saved;
      }),
    patchCommentTemplate: (_sessionId, id, body) =>
      answer("patchCommentTemplate", () => {
        templateOf(id).body = body;
        return { updated_at: new Date().toISOString() };
      }),
    deleteCommentTemplate: (_sessionId, id) =>
      answer("deleteCommentTemplate", () => {
        templateOf(id);
        server().commentTemplates = server().commentTemplates.filter(
          (t) => t.id !== id,
        );
        return { deleted_at: new Date().toISOString() };
      }),
    // putDone が返す current は、markRequestDone が返す値に合わせる。
    putDone: (_sessionId, seq, done, choiceKey) =>
      answer("putDone", () => {
        const target = found(
          server().requests.find((q) => q.seq === seq),
          `request ${seq}`,
        );
        const choice = target.choices.find((c) => c.key === choiceKey);
        // choiceKey が choices に無い putDone の 400 は、screen-decisions.ts の pressedRequestChoice に合わせる。
        if (done && choiceKey !== undefined && choice === undefined) {
          throw new original.SendError(
            400,
            `choice_key ${choiceKey} is not one of the choices`,
            "invalid_value",
          );
        }
        const current: RequestDecisionRow = {
          idx: 1,
          actor: "user",
          choice_key: done ? (choiceKey ?? null) : null,
          kind: done ? (choice?.kind ?? "completed") : null,
          reason: done ? (choice?.reason ?? null) : null,
          note: null,
          decided_at: new Date().toISOString(),
          decided_turn: 1,
        };
        target.current = current;
        return { current };
      }),
    deleteTermBody: (_sessionId, id) =>
      answer("deleteTermBody", () => {
        const target = found(
          server().terms.find((t) => t.id === id),
          `term-body ${id}`,
          "term_not_found",
        );
        server().terms = server().terms.filter((t) => t.id !== id);
        server().deletedTerms.push(target);
        return { id, term: target.term, deleted_at: new Date().toISOString() };
      }),
    restoreTermBody: (_sessionId, id) =>
      answer("restoreTermBody", () => {
        const target = found(
          server().deletedTerms.find((t) => t.id === id),
          `deleted term-body ${id}`,
          "term_not_found",
        );
        server().deletedTerms = server().deletedTerms.filter(
          (t) => t.id !== id,
        );
        // toSorted の順は、shared/store/terms.ts の listScreenTerms に合わせる。
        server().terms = [...server().terms, target].toSorted(
          (a, b) =>
            Number(a.term > b.term) - Number(a.term < b.term) || a.id - b.id,
        );
        return { id, term: target.term };
      }),
    postFileOpening: (_sessionId, body) =>
      answer("postFileOpening", () => {
        server().openedFiles.push(body);
        return { how: "reveal" as const };
      }),
  };
};
