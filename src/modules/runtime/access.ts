import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

import type { Game } from "@/generated/prisma/client";
import { env } from "@/lib/env";

/**
 * Game access gating. PASSWORD / ACCESS_CODE games hand the browser a
 * short-lived signed token (per game) after a successful unlock; the play
 * page and session APIs verify it on every request. Availability windows
 * are checked at entry — in-flight sessions may finish after the window
 * closes.
 */

const ACCESS_TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

/** Keyed by slug — known before any database lookup. */
export function accessCookieName(slug: string): string {
  return `qf_access_${slug}`;
}

function signPayload(payload: string): string {
  return createHmac("sha256", env.AUTH_SECRET).update(payload).digest("base64url");
}

export function issueAccessToken(slug: string, now = new Date()): string {
  const expires = now.getTime() + ACCESS_TOKEN_TTL_MS;
  const payload = `${slug}:${expires}`;
  return `${expires}.${signPayload(payload)}`;
}

export function verifyAccessToken(
  slug: string,
  token: string | null | undefined,
  now = new Date(),
): boolean {
  if (!token) {
    return false;
  }
  const [expiresRaw, signature] = token.split(".");
  if (!expiresRaw || !signature) {
    return false;
  }
  const expires = Number(expiresRaw);
  if (!Number.isFinite(expires) || expires < now.getTime()) {
    return false;
  }
  const expected = signPayload(`${slug}:${expires}`);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Entry decision
// ---------------------------------------------------------------------------

export type AccessDecision =
  | { status: "ok" }
  | { status: "locked"; mode: "PASSWORD" | "ACCESS_CODE" }
  | { status: "unavailable"; reason: "not-yet" | "expired" };

type AccessFields = Pick<
  Game,
  "slug" | "accessMode" | "availableFrom" | "availableUntil"
>;

export function decideAccess(
  game: AccessFields,
  accessToken: string | null | undefined,
  now = new Date(),
): AccessDecision {
  if (game.availableFrom && now < game.availableFrom) {
    return { status: "unavailable", reason: "not-yet" };
  }
  if (game.availableUntil && now > game.availableUntil) {
    return { status: "unavailable", reason: "expired" };
  }
  if (game.accessMode === "PUBLIC") {
    return { status: "ok" };
  }
  if (verifyAccessToken(game.slug, accessToken, now)) {
    return { status: "ok" };
  }
  return { status: "locked", mode: game.accessMode };
}

/** Normalized join-code comparison: case- and whitespace-insensitive. */
export function normalizeAccessCode(code: string): string {
  return code.replace(/\s+/g, "").toUpperCase();
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no lookalikes

export function generateAccessCode(length = 6): string {
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}
