import { describe, expect, it } from "vitest";

import {
  accessCookieName,
  decideAccess,
  generateAccessCode,
  issueAccessToken,
  normalizeAccessCode,
  verifyAccessToken,
} from "@/modules/runtime/access";

const NOW = new Date("2026-07-10T12:00:00Z");
const LATER = new Date("2026-07-11T12:00:00Z"); // +24h, past the 12h TTL

function gameWith(
  overrides: Partial<{
    accessMode: "PUBLIC" | "PASSWORD" | "ACCESS_CODE";
    availableFrom: Date | null;
    availableUntil: Date | null;
  }> = {},
) {
  return {
    slug: "test-game",
    accessMode: overrides.accessMode ?? ("PUBLIC" as const),
    availableFrom: overrides.availableFrom ?? null,
    availableUntil: overrides.availableUntil ?? null,
  };
}

describe("access tokens", () => {
  it("round-trips issue → verify for the same slug", () => {
    const token = issueAccessToken("test-game", NOW);
    expect(verifyAccessToken("test-game", token, NOW)).toBe(true);
  });

  it("rejects a token issued for a different slug", () => {
    const token = issueAccessToken("other-game", NOW);
    expect(verifyAccessToken("test-game", token, NOW)).toBe(false);
  });

  it("rejects an expired token", () => {
    const token = issueAccessToken("test-game", NOW);
    expect(verifyAccessToken("test-game", token, LATER)).toBe(false);
  });

  it("rejects a token whose expiry was tampered with", () => {
    const token = issueAccessToken("test-game", NOW);
    const [expires, signature] = token.split(".");
    const bumped = `${Number(expires) + 60_000}.${signature}`;
    expect(verifyAccessToken("test-game", bumped, NOW)).toBe(false);
  });

  it("rejects a token whose signature was tampered with", () => {
    const token = issueAccessToken("test-game", NOW);
    const [expires, signature] = token.split(".");
    const flipped = signature!.endsWith("A")
      ? `${signature!.slice(0, -1)}B`
      : `${signature!.slice(0, -1)}A`;
    expect(verifyAccessToken("test-game", `${expires}.${flipped}`, NOW)).toBe(
      false,
    );
  });

  it("rejects malformed and empty tokens", () => {
    expect(verifyAccessToken("test-game", null, NOW)).toBe(false);
    expect(verifyAccessToken("test-game", undefined, NOW)).toBe(false);
    expect(verifyAccessToken("test-game", "", NOW)).toBe(false);
    expect(verifyAccessToken("test-game", "not-a-token", NOW)).toBe(false);
    expect(verifyAccessToken("test-game", "12345.", NOW)).toBe(false);
    expect(verifyAccessToken("test-game", ".sig-only", NOW)).toBe(false);
  });

  it("scopes cookie names per game slug", () => {
    expect(accessCookieName("orbit-lab")).toBe("qf_access_orbit-lab");
    expect(accessCookieName("a")).not.toBe(accessCookieName("b"));
  });
});

describe("decideAccess", () => {
  it("allows PUBLIC games without any token", () => {
    expect(decideAccess(gameWith(), null, NOW)).toEqual({ status: "ok" });
  });

  it("locks PASSWORD games without a token", () => {
    expect(
      decideAccess(gameWith({ accessMode: "PASSWORD" }), null, NOW),
    ).toEqual({ status: "locked", mode: "PASSWORD" });
  });

  it("locks ACCESS_CODE games without a token", () => {
    expect(
      decideAccess(gameWith({ accessMode: "ACCESS_CODE" }), null, NOW),
    ).toEqual({ status: "locked", mode: "ACCESS_CODE" });
  });

  it("unlocks a protected game with a valid token", () => {
    const token = issueAccessToken("test-game", NOW);
    expect(
      decideAccess(gameWith({ accessMode: "PASSWORD" }), token, NOW),
    ).toEqual({ status: "ok" });
  });

  it("stays locked with a token for a different game", () => {
    const token = issueAccessToken("other-game", NOW);
    expect(
      decideAccess(gameWith({ accessMode: "PASSWORD" }), token, NOW),
    ).toEqual({ status: "locked", mode: "PASSWORD" });
  });

  it("reports not-yet before availableFrom, even with a valid token", () => {
    const token = issueAccessToken("test-game", NOW);
    const game = gameWith({
      availableFrom: new Date("2026-08-01T00:00:00Z"),
    });
    expect(decideAccess(game, token, NOW)).toEqual({
      status: "unavailable",
      reason: "not-yet",
    });
  });

  it("reports expired after availableUntil, even with a valid token", () => {
    const token = issueAccessToken("test-game", NOW);
    const game = gameWith({
      availableUntil: new Date("2026-07-01T00:00:00Z"),
    });
    expect(decideAccess(game, token, NOW)).toEqual({
      status: "unavailable",
      reason: "expired",
    });
  });

  it("allows entry inside an open window", () => {
    const game = gameWith({
      availableFrom: new Date("2026-07-01T00:00:00Z"),
      availableUntil: new Date("2026-08-01T00:00:00Z"),
    });
    expect(decideAccess(game, null, NOW)).toEqual({ status: "ok" });
  });
});

describe("access codes", () => {
  it("normalizes case and whitespace", () => {
    expect(normalizeAccessCode(" tr7 qkm ")).toBe("TR7QKM");
    expect(normalizeAccessCode("TR7QKM")).toBe("TR7QKM");
    expect(normalizeAccessCode("tr7\tqkm")).toBe("TR7QKM");
  });

  it("generates codes of the requested length from the safe alphabet", () => {
    for (let i = 0; i < 50; i += 1) {
      const code = generateAccessCode();
      expect(code).toHaveLength(6);
      expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]+$/);
      // No lookalike characters.
      expect(code).not.toMatch(/[01OIL]/);
    }
    expect(generateAccessCode(10)).toHaveLength(10);
  });

  it("generated codes survive their own normalization", () => {
    const code = generateAccessCode();
    expect(normalizeAccessCode(code)).toBe(code);
  });
});
