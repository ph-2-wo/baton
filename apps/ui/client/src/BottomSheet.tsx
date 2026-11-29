import { Drawer } from "@base-ui/react/drawer";
import { X } from "lucide-react";
import { useEffect, useEffectEvent, type ReactNode } from "react";
import { useText } from "./text";
import { dialogOpen, useWide } from "./wide";

export function BottomSheet({
  open,
  label,
  onClose,
  dock = false,
  children,
}: {
  open: boolean;
  label: string;
  onClose: () => void;
  dock?: boolean;
  children: ReactNode;
}) {
  const t = useText();
  const wide = useWide();
  const docked = dock && wide;
  const close = useEffectEvent(onClose);
  useEffect(() => {
    if (!docked || !open) {
      return;
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !dialogOpen()) {
        close();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
    };
  }, [docked, open]);
  if (docked) {
    return open ? (
      <aside className="pc-comment" aria-label={label}>
        <button
          type="button"
          className="pc-close"
          aria-label={t("pcShell.close")}
          onClick={onClose}
        >
          <X strokeWidth={1.8} aria-hidden="true" />
        </button>
        {children}
      </aside>
    ) : null;
  }
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          onClose();
        }
      }}
    >
      <Drawer.Portal>
        <Drawer.Backdrop className="sheet-bg" />
        <Drawer.Viewport className="sheet">
          <Drawer.Popup className="panel" aria-label={label}>
            <div className="grab" aria-hidden="true" />
            {children}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
