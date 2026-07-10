import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIES = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
];

/**
 * UX-only navigation gate: signed-out visitors to creator pages get sent to
 * /login instead of hitting a server-side redirect later. This is NOT
 * authorization — every creator page calls requireCreatorPage() and every
 * server action calls requireCreator(), which verify the JWT server-side.
 * A cookie-presence check keeps the proxy free of next-auth's beta
 * middleware wrapper (and of a second NextAuth instance); forging the
 * cookie's presence grants nothing. Non-GET requests (server actions)
 * pass through and authorize themselves.
 */
export default function proxy(request: NextRequest): NextResponse {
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

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/games/:path*",
    "/preview/:path*",
    "/banks/:path*",
  ],
};
