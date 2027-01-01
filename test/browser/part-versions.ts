import type { Part } from "../../shared/model/card";
import type { CardHistory } from "../../shared/model/responses";
import { fakeState, newServer, seedHistory } from "./gateway-fake";
import { action, chainOf } from "./gateway-seed";

const contentOf = (h: CardHistory, text: string) => {
  const found = h.contents.find((k) =>
    k.content.parts.some((p) => p.part === "text" && p.body === text),
  );
  if (found === undefined) {
    throw new Error("その版の中身が無い");
  }
  return found.content;
};

/** textOf は、版（1 か 2）ごとに違う文字列を返す。 */
export const servePartVersions = (
  textOf: (version: number) => string,
  before: Part[],
  now: Part[],
) => {
  const chain = chainOf("action", {
    seqs: [1, 2],
    versions: [
      [{ key: "c", body: textOf(1) }],
      [{ key: "c", body: textOf(2) }],
    ],
    seenThrough: 1,
    comparedWith: 1,
    changedSinceSeen: ["c"],
    changed: ["c"],
  });
  contentOf(chain.history, textOf(1)).parts.push(...before);
  contentOf(chain.history, textOf(2)).parts.push(...now);
  for (const c of chain.fields.cards) {
    if (c.content === undefined) {
      throw new Error("今の版のカードに中身が無い");
    }
    c.content.parts.push(...now);
    c.parts.push(...now.map((p) => p.part));
  }
  fakeState.server = newServer({ actions: [action(2, chain.fields)] });
  seedHistory(fakeState.server, "action", 2, chain.history);
};
