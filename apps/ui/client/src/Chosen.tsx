import { Check } from "lucide-react";
import { LANG } from "./text";

export function Chosen({ on, label }: { on: boolean; label: string }) {
  return on ? (
    <Check
      className="fchosen"
      strokeWidth={2}
      role="img"
      lang={LANG}
      aria-label={label}
    />
  ) : null;
}
