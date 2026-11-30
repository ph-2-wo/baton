import { useSyncExternalStore } from "react";

// styles.css の @media (min-width: 840px) と同じ幅にする。
export const WIDE_QUERY = "(min-width: 840px)";
const SIDEBAR_QUERY = "(min-width: 1200px)";
const SIDE_BY_SIDE_QUERY = "(min-width: 1120px)";

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = matchMedia(query);
      list.addEventListener("change", onChange);
      return () => {
        list.removeEventListener("change", onChange);
      };
    },
    () => matchMedia(query).matches,
  );
}

export const useWide = () => useMedia(WIDE_QUERY);

export const useSideBySide = () => useMedia(SIDE_BY_SIDE_QUERY);

export const sidebarDefaultOpen = () => matchMedia(SIDEBAR_QUERY).matches;

export const EDITABLE =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

export const inEditable = (e: KeyboardEvent): boolean =>
  e.target instanceof Element && e.target.closest(EDITABLE) !== null;

export const dialogOpen = (): boolean =>
  document.querySelector('[role="dialog"], .pswp--open') !== null;

export function keyIsFree(e: KeyboardEvent): boolean {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) {
    return false;
  }
  return !inEditable(e) && !dialogOpen();
}
