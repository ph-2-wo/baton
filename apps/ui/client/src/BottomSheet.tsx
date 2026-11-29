import { Drawer } from "@base-ui/react/drawer";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { useText } from "./text";
import { useWide } from "./wide";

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
  if (dock && wide) {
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
