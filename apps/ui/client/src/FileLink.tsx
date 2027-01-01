// Markdown.tsx が FileLink を読むので、このファイルは Markdown.tsx を import しない（循環させない）。
import { ChevronDown } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import type {
  FileOpenWay,
  FileRef,
  OpenerOs,
} from "../../../../shared/file-path";
import {
  editorUrl,
  fileUrl,
  isEditor,
  type FileOpenChoice,
} from "./fileOpening";
import { LANG, useText } from "./text";

export interface FileLinksValue {
  onUserComputer: boolean;
  choice: FileOpenChoice | null;
  os: OpenerOs | undefined;
  revealedPath: string | null;
  show: (file: FileRef) => void;
  openOnServer: (file: FileRef, how: FileOpenWay) => void;
}

export const FileLinksContext = createContext<FileLinksValue>({
  onUserComputer: false,
  choice: null,
  os: undefined,
  revealedPath: null,
  show: () => {
    // onUserComputer が false なので、Markdown.tsx は FileLink を render せず、show は呼ばれない。
  },
  openOnServer: () => {
    // show と同じ理由で、呼ばれない。
  },
});

export function FileLink({
  file,
  children,
}: {
  file: FileRef;
  children: ReactNode;
}) {
  const t = useText();
  const { choice, os, revealedPath, show, openOnServer } =
    useContext(FileLinksContext);
  const editor = choice !== null && isEditor(choice) ? choice : undefined;
  const way =
    choice === null || isEditor(choice) || os === undefined
      ? undefined
      : choice;
  return (
    <span className="flink" data-own-press>
      <a
        href={editor ? editorUrl(editor, file) : fileUrl(file)}
        onClick={(e) => {
          if (editor) {
            return;
          }
          e.preventDefault();
          if (way) {
            openOnServer(file, way);
          } else {
            show(file);
          }
        }}
      >
        {children}
      </a>
      <button
        type="button"
        className="fways"
        lang={LANG}
        aria-label={t("fileLink.ways")}
        aria-haspopup="dialog"
        onClick={() => {
          show(file);
        }}
      >
        <ChevronDown strokeWidth={1.8} aria-hidden="true" />
      </button>
      {revealedPath === file.path && (
        <span className="fnote" role="status" lang={LANG}>
          {t("fileLink.revealed")}
        </span>
      )}
    </span>
  );
}
