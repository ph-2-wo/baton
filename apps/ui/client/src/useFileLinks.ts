import { useEffect, useState } from "react";
import type { FileOpenWay, FileRef } from "../../../../shared/file-path";
import { runsOnUserComputer } from "../../../../shared/model/place";
import { postFileOpening } from "./api";
import type { FileLinksValue } from "./FileLink";
import {
  isEditor,
  openerOs,
  saveChoice,
  savedChoice,
  type FileOpenChoice,
} from "./fileOpening";
import { failureKind, type FailureKind } from "./failureKind";
import { setHold } from "./hold";

export interface FileTarget {
  file: FileRef;
  failure: FailureKind | null;
}

type SetTarget = (t: FileTarget | null) => void;

function useServerOpening(sessionId: string, setTarget: SetTarget) {
  const [busy, setBusy] = useState(false);
  const open = async (file: FileRef, how: FileOpenWay) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await postFileOpening(sessionId, { path: file.path, how });
      setTarget(null);
    } catch (e) {
      setTarget({ file, failure: failureKind(e, ["file_not_found"]) });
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
  const [target, setTarget] = useState<FileTarget | null>(null);
  const server = useServerOpening(sessionId, setTarget);
  useSheetHold(target !== null);

  const value: FileLinksValue = {
    onUserComputer: runsOnUserComputer(place),
    choice,
    os,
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
