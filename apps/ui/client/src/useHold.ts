import { useEffect } from "react";
import { setHold } from "./hold";

export function useHold(reason: string, on: boolean) {
  useEffect(() => {
    setHold(reason, on);
    return () => {
      setHold(reason, false);
    };
  }, [reason, on]);
}
