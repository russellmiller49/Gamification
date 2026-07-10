import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/modules/auth/password";
import {
  accessCookieName,
  issueAccessToken,
  normalizeAccessCode,
} from "@/modules/runtime/access";
import { toErrorResponse } from "@/modules/runtime/http";

const unlockSchema = z.object({
  password: z.string().min(1).max(200).optional(),
  code: z.string().min(1).max(50).optional(),
});

/**
 * Exchange a game password / access code for a signed, short-lived access
 * cookie. Deliberately returns the same 403 for "wrong secret" and
 * "wrong kind of secret" — no oracle.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const body: unknown = await request.json().catch(() => ({}));
    const input = unlockSchema.parse(body);

    const game = await prisma.game.findUnique({
      where: { slug },
      select: {
        slug: true,
        status: true,
        deletedAt: true,
        accessMode: true,
        accessPasswordHash: true,
        accessCode: true,
      },
    });
    if (!game || game.deletedAt || game.status !== "PUBLISHED") {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "This game is not available" } },
        { status: 404 },
      );
    }

    let granted = false;
    if (
      game.accessMode === "PASSWORD" &&
      input.password &&
      game.accessPasswordHash
    ) {
      granted = await verifyPassword(game.accessPasswordHash, input.password);
    } else if (
      game.accessMode === "ACCESS_CODE" &&
      input.code &&
      game.accessCode
    ) {
      granted =
        normalizeAccessCode(input.code) === normalizeAccessCode(game.accessCode);
    } else if (game.accessMode === "PUBLIC") {
      granted = true;
    }

    if (!granted) {
      return NextResponse.json(
        {
          error: {
            code: "FORBIDDEN",
            message:
              game.accessMode === "PASSWORD"
                ? "Wrong password"
                : "Wrong access code",
          },
        },
        { status: 403 },
      );
    }

    const response = NextResponse.json({ ok: true });
    response.cookies.set(accessCookieName(game.slug), issueAccessToken(game.slug), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    return response;
  } catch (error) {
    return toErrorResponse(error);
  }
}
