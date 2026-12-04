import { Drawer } from "@base-ui/react/drawer";
import {
  Check,
  FolderOpen,
  SquareArrowOutUpRight,
  SquareCode,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  FILE_OPEN_WAYS,
  type FileOpenWay,
  type FileRef,
  type OpenerOs,
} from "../../../../shared/file-path";
import { BottomSheet } from "./BottomSheet";
import { COPY_LABEL, CopyIcon, useCopy } from "./Copy";
import { FileLinksContext } from "./FileLink";
import { EDITORS, editorUrl, type FileOpenChoice } from "./fileOpening";
import { LANG, useText } from "./text";
import { useFileLinks, type FileTarget } from "./useFileLinks";

interface Props {
  target: FileTarget | null;
  os: OpenerOs | undefined;
  choice: FileOpenChoice | null;
  busy: boolean;
  choose: (c: FileOpenChoice) => void;
  close: () => void;
}

const nameOf = (file: FileRef) => {
  const name = file.path.split(/[\\/]/u).findLast((s) => s !== "") ?? file.path;
  return file.line === undefined ? name : `${name}:${String(file.line)}`;
};

function Chosen({ on }: { on: boolean }) {
  const t = useText();
  return on ? (
    <Check
      className="fchosen"
      strokeWidth={2}
      role="img"
      lang={LANG}
      aria-label={t("fileSheet.chosen")}
    />
  ) : null;
}

function WayButton({
  icon,
  label,
  on,
  busy,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  on: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      className={on ? "opt on" : "opt"}
      lang={LANG}
      disabled={busy}
      onClick={onPress}
    >
      {icon}
      <span>{label}</span>
      <Chosen on={on} />
    </button>
  );
}

const WAY_ICONS: Record<FileOpenWay, ReactNode> = {
  reveal: <FolderOpen strokeWidth={1.8} aria-hidden="true" />,
  open: <SquareArrowOutUpRight strokeWidth={1.8} aria-hidden="true" />,
};

function FileSheet({ target, os, choice, busy, choose, close }: Props) {
  const t = useText();
  const copied = useCopy();
  const file = target?.file;
  return (
    <BottomSheet
      open={target !== null}
      label={t("fileSheet.label")}
      onClose={close}
    >
      <Drawer.Title className="fname">{file && nameOf(file)}</Drawer.Title>
      <p className="fpath">{file?.path}</p>
      <div className="fopts">
        {file &&
          EDITORS.map((e) => (
            <a
              key={e}
              className={choice === e ? "opt on" : "opt"}
              href={editorUrl(e, file)}
              lang={LANG}
              onClick={() => {
                choose(e);
              }}
            >
              <SquareCode strokeWidth={1.8} aria-hidden="true" />
              <span>{t(`fileSheet.editor.${e}`)}</span>
              <Chosen on={choice === e} />
            </a>
          ))}
        {os !== undefined &&
          FILE_OPEN_WAYS.map((w) => (
            <WayButton
              key={w}
              icon={WAY_ICONS[w]}
              label={t(
                w === "reveal" ? `fileSheet.reveal.${os}` : "fileSheet.open",
              )}
              on={choice === w}
              busy={busy}
              onPress={() => {
                choose(w);
              }}
            />
          ))}
        <button
          type="button"
          className="opt"
          lang={LANG}
          onClick={() => {
            if (file) {
              void copied.run(file.path);
            }
          }}
        >
          <CopyIcon state={copied.state} />
          <span>{t("fileSheet.copyPath")}</span>
        </button>
        <span className="sr" role="status" lang={LANG}>
          {copied.state === "idle" ? "" : t(COPY_LABEL[copied.state])}
        </span>
      </div>
      <p className="err" lang={LANG} hidden={!target?.failure}>
        {target?.failure ? t(`fileSheet.openFailed.${target.failure}`) : ""}
      </p>
    </BottomSheet>
  );
}

// FileSheet は Drawer の Portal に描くので、置き場所は children の隣でよい。
export function FileLinks({
  sessionId,
  place,
  children,
}: {
  sessionId: string;
  place: string | null;
  children: ReactNode;
}) {
  const files = useFileLinks(sessionId, place);
  return (
    <FileLinksContext value={files.value}>
      {children}
      <FileSheet
        {...files.sheet}
        os={files.value.os}
        choice={files.value.choice}
      />
    </FileLinksContext>
  );
}
