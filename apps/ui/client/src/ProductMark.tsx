import { createLucideIcon } from "lucide-react";
import { useId } from "react";

// ProductGlyph は、icon.svg を lucide のアイコンと同じ線で描き直したもの。
const ProductGlyph = createLucideIcon("product-mark", [
  [
    "path",
    {
      d: "M16 9V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10.286a.71.71 0 0 0 1.212.502l2.202-2.202A2 2 0 0 1 6.828 12H8",
      key: "back",
    },
  ],
  [
    "path",
    {
      d: "M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z",
      key: "front",
    },
  ],
  ["path", { d: "m12 14 2 2 4-4", key: "check" }],
]);

// gradientUnits を userSpaceOnUse にするのは、既定では path ごとにグラデーションが始まり直すため。
export function ProductMark({ label }: { label: string }) {
  const id = useId();
  return (
    <ProductGlyph
      className="empty product-mark"
      strokeWidth={1.8}
      nonScalingStroke
      color={`url(#${id})`}
      role="img"
      aria-label={label}
    >
      <linearGradient
        id={id}
        gradientUnits="userSpaceOnUse"
        x1="2"
        y1="2"
        x2="22"
        y2="22"
      >
        <stop offset="0" />
        <stop offset=".5" />
        <stop offset="1" />
      </linearGradient>
    </ProductGlyph>
  );
}
