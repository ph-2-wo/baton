import type { Part } from "../../shared/model/card";
import { fakeState, newServer, seedEarlier } from "./gateway-fake";
import { action, chainOf } from "./gateway-seed";

/** textOf は、バージョン（1 か 2）ごとに違う文字列を返す。 */
export const servePartVersions = (
  textOf: (version: number) => string,
  before: Part[],
  now: Part[],
) => {
  const { fields, earlier } = chainOf("action", {
    seqs: [1, 2],
    versions: [
      [{ key: "c", body: textOf(1), more: before }],
      [{ key: "c", body: textOf(2), more: now }],
    ],
    seenThrough: 1,
    comparedWith: 1,
    changedSinceSeen: ["c"],
    changed: ["c"],
  });
  fakeState.server = newServer({ actions: [action(2, fields)] });
  seedEarlier(fakeState.server, "action", 2, earlier);
};
