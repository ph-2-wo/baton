import type { ScreenAction, ScreenRequest } from "../../shared/model/responses";
import type { ItemKind } from "../../apps/ui/client/src/api";
import type { FakeServer } from "./gateway-fake";

const findItem = (
  server: FakeServer,
  kind: ItemKind,
  seq: number,
): ScreenAction | ScreenRequest | undefined =>
  kind === "action"
    ? server.actions.find((a) => a.seq === seq)
    : server.requests.find((q) => q.seq === seq);

// 読み戻す相手が前提のデータに無いときは、空や null を返さずに失敗するのは、seq を取り違えたテストが、空の期待値で通ってしまうため。
export const seeded = (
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

// shared/store/chains.ts の chainCommentRows が、seq に付けた Comment を返す項目。
export const holdersOf = (
  server: FakeServer,
  kind: ItemKind,
  seq: number,
): (ScreenAction | ScreenRequest)[] =>
  (kind === "action" ? server.actions : server.requests).filter((x) =>
    x.chain.includes(seq),
  );

export const savedTexts = (server: FakeServer, kind: ItemKind, seq: number) => {
  const [holder] = holdersOf(server, kind, seq);
  if (holder === undefined) {
    throw new Error(`前提のデータに ${kind} ${seq} が無い`);
  }
  return holder.chain_comments.filter((c) => c.seq === seq).map((c) => c.text);
};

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

export const savedExamples = (server: FakeServer) =>
  server.examples.map((x) => `${x.session_id} ${x.kind} ${x.seq}`);
