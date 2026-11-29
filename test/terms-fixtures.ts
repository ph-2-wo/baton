import { S, type setup } from "./helpers";

export const OTHER = "session_02def";

export type Agent = ReturnType<typeof setup>["agent"];
export const put = (agent: Agent, term: string, body: string, session = S) =>
  agent.addTerm({ term, body }, session);
export const listed = async (agent: Agent, session = S) =>
  ((await agent.terms(session)).body as { terms?: unknown }).terms;
export const bodyPath = (id: number, session = S) =>
  `/sessions/${session}/term-bodies/${id}`;
