import { useEffect } from "react";
import { inEditable } from "./wide";

export function usePageKeys(blocked: boolean, step: (by: number) => void) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (blocked || inEditable(e)) {
        return;
      }
      if (e.key === "PageDown") {
        step(1);
      }
      if (e.key === "PageUp") {
        step(-1);
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
    };
  });
}
