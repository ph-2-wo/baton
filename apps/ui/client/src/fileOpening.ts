import {
  FILE_OPEN_WAYS,
  isOpenerOs,
  type FileOpenWay,
  type FileRef,
  type OpenerOs,
} from "../../../../shared/file-path";

export const EDITORS = ["vscode", "cursor"] as const;
export type Editor = (typeof EDITORS)[number];
export type FileOpenChoice = Editor | FileOpenWay;

export const isEditor = (c: FileOpenChoice): c is Editor =>
  EDITORS.some((e) => e === c);

// C: のようなドライブの区切りは、percent-encoding せずに残す。
const encodedPath = (path: string) => {
  const slashed = path.replaceAll("\\", "/");
  const encoded = slashed
    .split("/")
    .map((s, i) =>
      i === 0 && /^[A-Za-z]:$/u.test(s) ? s : encodeURIComponent(s),
    )
    .join("/");
  return encoded.startsWith("/") ? encoded : `/${encoded}`;
};

export function editorUrl(editor: Editor, file: FileRef): string {
  const column = file.column === undefined ? "" : `:${String(file.column)}`;
  const at = file.line === undefined ? "" : `:${String(file.line)}${column}`;
  return `${editor}://file${encodedPath(file.path)}${at}`;
}

export const fileUrl = (file: FileRef) => `file://${encodedPath(file.path)}`;

export const serverOnUserComputer = () =>
  document
    .querySelector('meta[name="on-user-computer"]')
    ?.getAttribute("content") === "true";

export function openerOs(): OpenerOs | undefined {
  const os = document
    .querySelector('meta[name="file-opener"]')
    ?.getAttribute("content");
  return isOpenerOs(os) ? os : undefined;
}

const CHOICE_KEY = "baton.file-open";
const CHOICES: ReadonlySet<string> = new Set([...EDITORS, ...FILE_OPEN_WAYS]);

// localStorage は、プライベートブラウズや、サイトのデータを拒む設定で、読み書きが例外を投げる。
export function savedChoice(): FileOpenChoice | null {
  try {
    const v = localStorage.getItem(CHOICE_KEY);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- CHOICES は FileOpenChoice の値を全部並べたもの。
    return v !== null && CHOICES.has(v) ? (v as FileOpenChoice) : null;
  } catch {
    return null;
  }
}

export function saveChoice(c: FileOpenChoice): boolean {
  try {
    localStorage.setItem(CHOICE_KEY, c);
    return true;
  } catch {
    return false;
  }
}
