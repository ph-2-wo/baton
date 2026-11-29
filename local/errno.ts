export const hasCode = (e: unknown, code: string): boolean =>
  e instanceof Error && "code" in e && e.code === code;
