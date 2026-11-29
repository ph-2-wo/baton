import type { ErrorCode } from "../../../../shared/model/requests";
import { NetworkError, SendError } from "./api";

export type FailureKind = "network" | "gone" | "unknown";

export const GONE = {
  card: ["action_not_found", "user_request_not_found"],
  term: ["term_not_found"],
} as const satisfies Record<string, readonly ErrorCode[]>;

export function failureKind(
  e: unknown,
  gone: readonly ErrorCode[] = [],
): FailureKind {
  if (e instanceof NetworkError) {
    return "network";
  }
  if (e instanceof SendError) {
    if (e.code === undefined || e.status >= 500) {
      return "network";
    }
    return gone.includes(e.code) ? "gone" : "unknown";
  }
  return "unknown";
}

// SendError と NetworkError は、api.ts の call が呼び出しごとに1回残すので、ここでは残さない。
export function logUnexpected(e: unknown): void {
  if (!(e instanceof NetworkError || e instanceof SendError)) {
    console.error("unexpected error", e);
  }
}
