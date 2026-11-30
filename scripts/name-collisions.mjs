import path from "node:path";

const nameKey = (file) => {
  const base = path.posix.basename(file);
  const stem = base.slice(0, base.length - path.posix.extname(base).length);
  return `${path.posix.dirname(file)}/${stem.toLowerCase()}`;
};

export function findNameCollisions(files) {
  const groups = new Map();
  for (const file of new Set(files)) {
    const key = nameKey(file);
    groups.set(key, [...(groups.get(key) ?? []), file]);
  }
  return [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) => group.toSorted())
    .toSorted((a, b) => a[0].localeCompare(b[0]));
}
