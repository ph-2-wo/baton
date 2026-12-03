import { useEffect, useState } from "react";
import type { FileOpenWay, FileRef } from "../../../../shared/file-path";
import { runsOnUserComputer } from "../../../../shared/model/place";
import type { FileLinksValue } from "./FileLink";
import { SendError, postFileOpening } from "./api";
import {
  isEditor,
  openerOs,
  saveChoice,
  savedChoice,
  serverOnUserComputer,
  type FileOpenChoice,
} from "./fileOpening";
import { failureKind, type FailureKind } from "./failureKind";
import { setHold } from "./hold";

type FileOpenFailure = FailureKind | "unopenable";

export interface FileTarget {
  file: FileRef;
  failure: FileOpenFailure | null;
}

const openFailure = (e: unknown): FileOpenFailure =>
  e instanceof SendError && e.code === "file_open_failed"
    ? "unopenable"
    : failureKind(e, ["file_not_found"]);

type SetTarget = (t: FileTarget | null) => void;

function useRevealedPath() {
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => {
    if (path === null) {
      return;
    }
    const timer = setTimeout(() => {
      setPath(null);
    }, 4000);
    return () => {
      clearTimeout(timer);
    };
  }, [path]);
  return [path, setPath] as const;
}

function useServerOpening(
  sessionId: string,
  setTarget: SetTarget,
  setRevealed: (path: string) => void,
) {
  const [busy, setBusy] = useState(false);
  const open = async (file: FileRef, how: FileOpenWay) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      const opened = await postFileOpening(sessionId, { path: file.path, how });
      setTarget(null);
      if (opened.how !== how) {
        setRevealed(file.path);
      }
    } catch (e) {
      setTarget({ file, failure: openFailure(e) });
    } finally {
      setBusy(false);
    }
  };
  return { busy, open };
}

function useSheetHold(open: boolean) {
  useEffect(() => {
    setHold("file", open);
    return () => {
      setHold("file", false);
    };
  }, [open]);
}

export function useFileLinks(sessionId: string, place: string | null) {
  const [choice, setChoice] = useState(savedChoice);
  const [os] = useState(openerOs);
  const [serverHere] = useState(serverOnUserComputer);
  const [target, setTarget] = useState<FileTarget | null>(null);
  const [revealedPath, setRevealed] = useRevealedPath();
  const server = useServerOpening(sessionId, setTarget, setRevealed);
  useSheetHold(target !== null);

  const value: FileLinksValue = {
    onUserComputer: runsOnUserComputer(place, serverHere),
    choice,
    os,
    revealedPath,
    show: (file) => {
      setTarget({ file, failure: null });
    },
    openOnServer: (file, how) => {
      void server.open(file, how);
    },
  };
  const choose = (c: FileOpenChoice) => {
    saveChoice(c);
    setChoice(c);
    if (target === null || isEditor(c)) {
      setTarget(null);
    } else {
      void server.open(target.file, c);
    }
  };
  const close = () => {
    setTarget(null);
  };
  return { value, sheet: { target, busy: server.busy, choose, close } };
}
