import { NextResponse, type NextRequest } from "next/server";

import { prisma } from "@/lib/prisma";
import { frameAncestorsValue } from "@/modules/games/embed";

const SESSION_COOKIES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
];

/**
 * Two independent jobs, both request-shaping rather than authorization:
 *
 * 1. Creator pages — UX-only navigation gate: signed-out visitors get sent
 *    to /login instead of hitting a server-side redirect later. This is NOT
 *    authorization — every creator page calls requireCreatorPage() and every
 *    server action calls requireCreator(), which verify the JWT server-side.
 *    A cookie-presence check keeps the proxy free of next-auth's beta
 *    middleware wrapper; forging the cookie's presence grants nothing.
 *
 * 2. /play pages — per-game embed control: games with a configured
 *    embedAllowedOrigins list get a CSP frame-ancestors header so browsers
 *    refuse to iframe them elsewhere. Empty list = embeddable anywhere.
 *    This controls only the framing context; game access itself is
 *    enforced by signed access tokens in the runtime services.
 */
export default async function proxy(
  request: NextRequest,
): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/play/")) {
    return withEmbedPolicy(request);
  }

  if (request.method !== "GET") {
    return NextResponse.next();
  }
  const hasSessionCookie = SESSION_COOKIES.some((name) =>
    request.cookies.has(name),
  );
  if (!hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next();
}

// Tiny TTL cache so the proxy doesn't hit the database on every /play
// request. A creator's allow-list edit is live within CACHE_TTL_MS.
const CACHE_TTL_MS = 30_000;
const embedCache = new Map<string, { origins: string[]; expires: number }>();

async function lookupEmbedOrigins(slug: string): Promise<string[]> {
  const cached = embedCache.get(slug);
  if (cached && cached.expires > Date.now()) {
    return cached.origins;
  }
  const game = await prisma.game.findUnique({
    where: { slug },
    select: { embedAllowedOrigins: true },
  });
  const origins = game?.embedAllowedOrigins ?? [];
  embedCache.set(slug, { origins, expires: Date.now() + CACHE_TTL_MS });
  return origins;
}

async function withEmbedPolicy(request: NextRequest): Promise<NextResponse> {
  const response = NextResponse.next();
  if (request.method !== "GET") {
    return response;
  }
  const slug = request.nextUrl.pathname.split("/")[2];
  if (!slug) {
    return response;
  }
  try {
    const csp = frameAncestorsValue(await lookupEmbedOrigins(slug));
    if (csp) {
      response.headers.set("Content-Security-Policy", csp);
    }
  } catch (error) {
    // Fail open: embed control is hardening for the framing context; game
    // access itself is enforced by the runtime services. Don't take the
    // game down over a transient lookup failure.
    console.error("embed policy lookup failed", error);
  }
  return response;
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/games/:path*",
    "/preview/:path*",
    "/banks/:path*",
    "/play/:path*",
  ],
};
