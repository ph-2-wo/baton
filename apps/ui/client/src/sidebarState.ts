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

// open は、Screen がセッションごとに作り直されるので、その上の SessionPage が useSidebarState で持つ。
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
