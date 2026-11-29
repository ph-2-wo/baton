import { Drawer } from "@base-ui/react/drawer";
import type { ReactNode } from "react";

export function BottomSheet({
  open,
  label,
  onClose,
  children,
}: {
  open: boolean;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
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
