import { randomBytes } from "node:crypto";

import { cookies } from "next/headers";

import type { Learner } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export const LEARNER_COOKIE = "qf_learner";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // 180 days

/**
 * Resolves the anonymous learner for this browser, creating one on first
 * contact. The cookie is best-effort continuity — third-party iframe
 * contexts may refuse it, in which case each visit gets a fresh learner and
 * the sessionId returned to the client carries the state instead.
 */
export async function getOrCreateAnonymousLearner(
  displayName?: string,
): Promise<Learner> {
  const cookieStore = await cookies();
  const existingKey = cookieStore.get(LEARNER_COOKIE)?.value;

  if (existingKey) {
    const learner = await prisma.learner.findUnique({
      where: { anonymousKey: existingKey },
    });
    if (learner && !learner.deletedAt) {
      if (displayName && displayName !== learner.displayName) {
        return prisma.learner.update({
          where: { id: learner.id },
          data: { displayName },
        });
      }
      return learner;
    }
  }

  const anonymousKey = randomBytes(24).toString("base64url");
  const learner = await prisma.learner.create({
    data: {
      kind: "ANONYMOUS",
      anonymousKey,
      displayName: displayName ?? null,
    },
  });

  cookieStore.set(LEARNER_COOKIE, anonymousKey, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });

  return learner;
}

export async function getLearnerKeyFromCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(LEARNER_COOKIE)?.value ?? null;
}
