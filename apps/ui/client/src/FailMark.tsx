import { CircleAlert } from "lucide-react";
import { LANG } from "./text";

export function FailMark({
  label,
  badge = false,
}: {
  label: string;
  badge?: boolean;
}) {
  return (
    <CircleAlert
      className={badge ? "fmark badge" : "fmark"}
      strokeWidth={2}
      role="img"
      lang={LANG}
      aria-label={label}
    />
  );
}
