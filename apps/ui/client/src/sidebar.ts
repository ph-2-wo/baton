import { createContext, useContext, useState } from "react";
import { sidebarDefaultOpen } from "./wide";

export interface SidebarState {
  open: boolean;
  toggle: () => void;
}

export const SidebarContext = createContext<SidebarState>({
  open: false,
  toggle: () => {
    // Provider の外では、開閉しない。
  },
});

// 開閉は、セッションを移っても保つので、セッションごとに作り直される Screen より上の SessionPage が持つ。
export function useSidebarState(): SidebarState {
  const [open, setOpen] = useState(sidebarDefaultOpen);
  return {
    open,
    toggle: () => {
      setOpen((o) => !o);
    },
  };
}

export const useSidebar = () => useContext(SidebarContext);
