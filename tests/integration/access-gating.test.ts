import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/modules/auth/password";
import { POST as unlockRoute } from "@/app/api/play/[slug]/unlock/route";
import {
  accessCookieName,
  issueAccessToken,
} from "@/modules/runtime/access";
import { getPlayEntry, startSession } from "@/modules/runtime/service";
import { publishGame } from "@/modules/publishing/service";
import {
  createGameWithQuestions,
  createTestLearner,
  truncateAll,
} from "./helpers/db";

beforeEach(async () => {
  await truncateAll();
});

interface AccessOverrides {
  accessMode?: "PUBLIC" | "PASSWORD" | "ACCESS_CODE";
  accessPasswordHash?: string;
  accessCode?: string;
  availableFrom?: Date;
  availableUntil?: Date;
}

/** Published game with access settings applied directly (creator UI is P5b). */
async function publishedGameWithAccess(overrides: AccessOverrides) {
  const fixture = await createGameWithQuestions();
  const published = await publishGame(fixture.creatorId, fixture.gameId);
  if (!published.ok) {
    throw new Error("fixture publish failed");
  }
  const game = await prisma.game.update({
    where: { id: fixture.gameId },
    data: overrides,
  });
  return { ...fixture, slug: game.slug };
}

function unlockRequest(slug: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost:3000/api/play/${slug}/unlock`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function callUnlock(slug: string, body: unknown) {
  const response = await unlockRoute(unlockRequest(slug, body), {
    params: Promise.resolve({ slug }),
  });
  return {
    status: response.status,
    cookie: response.cookies.get(accessCookieName(slug))?.value ?? null,
  };
}

describe("password-protected games", () => {
  it("locks entry until the password is exchanged for a token", async () => {
    const { slug } = await publishedGameWithAccess({
      accessMode: "PASSWORD",
      accessPasswordHash: await hashPassword("open sesame"),
    });

    const before = await getPlayEntry(slug, null);
    expect(before).toMatchObject({ status: "locked", mode: "PASSWORD" });

    const wrong = await callUnlock(slug, { password: "wrong guess" });
    expect(wrong.status).toBe(403);
    expect(wrong.cookie).toBeNull();

    const right = await callUnlock(slug, { password: "open sesame" });
    expect(right.status).toBe(200);
    expect(right.cookie).not.toBeNull();

    const after = await getPlayEntry(slug, right.cookie);
    expect(after.status).toBe("ok");
  });

  it("refuses to start a session without a valid token, allows with one", async () => {
    const { slug } = await publishedGameWithAccess({
      accessMode: "PASSWORD",
      accessPasswordHash: await hashPassword("open sesame"),
    });
    const learner = await createTestLearner();

    await expect(
      startSession({ slug, learnerId: learner.id, accessToken: null }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      startSession({
        slug,
        learnerId: learner.id,
        accessToken: "1234.garbage-signature",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const { cookie } = await callUnlock(slug, { password: "open sesame" });
    const payload = await startSession({
      slug,
      learnerId: learner.id,
      accessToken: cookie,
    });
    expect(payload.sessionId).toBeTruthy();
  });

  it("does not accept a code where a password is required (no oracle)", async () => {
    const { slug } = await publishedGameWithAccess({
      accessMode: "PASSWORD",
      accessPasswordHash: await hashPassword("open sesame"),
      accessCode: "TR7QKM", // stale leftover — mode is what counts
    });
    const attempt = await callUnlock(slug, { code: "TR7QKM" });
    expect(attempt.status).toBe(403);
    expect(attempt.cookie).toBeNull();
  });
});

describe("access-code games", () => {
  it("accepts the code case- and whitespace-insensitively", async () => {
    const { slug } = await publishedGameWithAccess({
      accessMode: "ACCESS_CODE",
      accessCode: "TR7QKM",
    });

    expect(await getPlayEntry(slug, null)).toMatchObject({
      status: "locked",
      mode: "ACCESS_CODE",
    });

    const wrong = await callUnlock(slug, { code: "NOPE99" });
    expect(wrong.status).toBe(403);

    const sloppy = await callUnlock(slug, { code: "  tr7 qkm " });
    expect(sloppy.status).toBe(200);
    expect(sloppy.cookie).not.toBeNull();

    const entry = await getPlayEntry(slug, sloppy.cookie);
    expect(entry.status).toBe("ok");
  });

  it("a token issued for a different slug does not unlock this game", async () => {
    const { slug } = await publishedGameWithAccess({
      accessMode: "ACCESS_CODE",
      accessCode: "AAAAAA",
    });
    const tokenForOtherSlug = issueAccessToken("some-other-game");
    const entry = await getPlayEntry(slug, tokenForOtherSlug);
    expect(entry).toMatchObject({ status: "locked", mode: "ACCESS_CODE" });
  });
});

describe("availability windows", () => {
  it("blocks entry before availableFrom with reason not-yet", async () => {
    const { slug } = await publishedGameWithAccess({
      availableFrom: new Date(Date.now() + 60 * 60 * 1000),
    });
    const entry = await getPlayEntry(slug, null);
    expect(entry).toMatchObject({ status: "unavailable", reason: "not-yet" });

    const learner = await createTestLearner();
    await expect(
      startSession({ slug, learnerId: learner.id, accessToken: null }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("blocks entry after availableUntil with reason expired", async () => {
    const { slug } = await publishedGameWithAccess({
      availableUntil: new Date(Date.now() - 60 * 60 * 1000),
    });
    const entry = await getPlayEntry(slug, null);
    expect(entry).toMatchObject({ status: "unavailable", reason: "expired" });
  });

  it("windows trump a valid unlock token", async () => {
    const { slug } = await publishedGameWithAccess({
      accessMode: "ACCESS_CODE",
      accessCode: "TR7QKM",
      availableUntil: new Date(Date.now() - 60 * 60 * 1000),
    });
    const token = issueAccessToken(slug);
    const entry = await getPlayEntry(slug, token);
    expect(entry).toMatchObject({ status: "unavailable", reason: "expired" });
  });

  it("allows entry inside an open window", async () => {
    const { slug } = await publishedGameWithAccess({
      availableFrom: new Date(Date.now() - 60 * 60 * 1000),
      availableUntil: new Date(Date.now() + 60 * 60 * 1000),
    });
    const entry = await getPlayEntry(slug, null);
    expect(entry.status).toBe("ok");
  });
});

describe("public games", () => {
  it("still enter without any token (regression)", async () => {
    const { slug } = await publishedGameWithAccess({});
    const entry = await getPlayEntry(slug, null);
    expect(entry.status).toBe("ok");
    const learner = await createTestLearner();
    const payload = await startSession({ slug, learnerId: learner.id });
    expect(payload.sessionId).toBeTruthy();
  });
});
