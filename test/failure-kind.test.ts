import { describe, expect, it } from "vitest";
import { NetworkError, SendError } from "../apps/ui/client/src/api";
import { failureKind, GONE } from "../apps/ui/client/src/failureKind";

describe("failureKind", () => {
  it("fetch の失敗を包んだ NetworkError（時間切れを含む）は、通信の類", () => {
    expect(
      failureKind(new NetworkError(new TypeError("Failed to fetch"))),
    ).toBe("network");
    expect(
      failureKind(new NetworkError(new DOMException("t", "TimeoutError"))),
    ).toBe("network");
  });

  it("本文が JSON でない応答は、状態コードが 404 でも、通信の類", () => {
    expect(failureKind(new SendError(403, "403"))).toBe("network");
    expect(failureKind(new SendError(404, "404"), GONE.term)).toBe("network");
  });

  it("499 は種類で分け、500 以上は種類があっても通信の類", () => {
    expect(failureKind(new SendError(499, "x", "forbidden_origin"))).toBe(
      "unknown",
    );
    expect(failureKind(new SendError(500, "x", "invalid_value"))).toBe(
      "network",
    );
    expect(failureKind(new SendError(503, "x", "session_not_found"))).toBe(
      "network",
    );
  });

  it("場面の一覧に入る種類は、もう無い類", () => {
    expect(
      failureKind(new SendError(404, "x", "term_not_found"), GONE.term),
    ).toBe("gone");
    expect(
      failureKind(new SendError(404, "x", "action_not_found"), GONE.card),
    ).toBe("gone");
    expect(
      failureKind(new SendError(404, "x", "user_request_not_found"), GONE.card),
    ).toBe("gone");
  });

  it("場面の一覧に無い *_not_found は、原因が分からない類", () => {
    expect(
      failureKind(new SendError(404, "x", "term_not_found"), GONE.card),
    ).toBe("unknown");
    expect(
      failureKind(new SendError(404, "x", "session_not_found"), GONE.card),
    ).toBe("unknown");
    expect(
      failureKind(new SendError(404, "x", "route_not_found"), GONE.term),
    ).toBe("unknown");
    expect(failureKind(new SendError(404, "x", "term_not_found"))).toBe(
      "unknown",
    );
  });

  it("それ以外の種類は、原因が分からない類", () => {
    expect(failureKind(new SendError(400, "x", "invalid_value"))).toBe(
      "unknown",
    );
    expect(failureKind(new SendError(401, "x", "unauthorized"))).toBe(
      "unknown",
    );
  });

  it("包まれていない例外（TypeError・AbortError）と、Error でない値は、原因が分からない類", () => {
    expect(failureKind(new TypeError("x"))).toBe("unknown");
    expect(failureKind(new DOMException("a", "AbortError"))).toBe("unknown");
    expect(failureKind(new Error("x"))).toBe("unknown");
    expect(failureKind("boom")).toBe("unknown");
    expect(failureKind(null)).toBe("unknown");
    expect(failureKind(undefined)).toBe("unknown");
  });
});
