// apps/ui/client のバンドルからも読むので、zod を読まないファイルに置く。
export const TONES = ["problem", "key", "ok", "unknown"] as const;
export type Tone = (typeof TONES)[number];
