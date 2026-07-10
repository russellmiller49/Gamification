import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/modules/auth/password";
import {
  regenerateGameAccessCode,
  updateGameAccess,
} from "@/modules/games/service";
import { createGameWithQuestions, truncateAll } from "./helpers/db";

beforeEach(async () => {
  await truncateAll();
});

const OPEN_WINDOW = { availableFrom: null, availableUntil: null };

describe("updateGameAccess", () => {
  it("stores a hashed password, never the plaintext", async () => {
    const { creatorId, gameId } = await createGameWithQuestions();
    await updateGameAccess(creatorId, gameId, {
      accessMode: "PASSWORD",
      newPassword: "open sesame",
      ...OPEN_WINDOW,
      embedAllowedOrigins: [],
    });
    const game = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(game.accessMode).toBe("PASSWORD");
    expect(game.accessPasswordHash).not.toBeNull();
    expect(game.accessPasswordHash).not.toContain("open sesame");
    expect(await verifyPassword(game.accessPasswordHash!, "open sesame")).toBe(
      true,
    );
  });

  it("rejects enabling password mode with no password set", async () => {
    const { creatorId, gameId } = await createGameWithQuestions();
    await expect(
      updateGameAccess(creatorId, gameId, {
        accessMode: "PASSWORD",
        ...OPEN_WINDOW,
        embedAllowedOrigins: [],
      }),
    ).rejects.toMatchObject({ code: "UNPROCESSABLE" });
  });

  it("keeps the stored password when none is provided on later saves", async () => {
    const { creatorId, gameId } = await createGameWithQuestions();
    await updateGameAccess(creatorId, gameId, {
      accessMode: "PASSWORD",
      newPassword: "open sesame",
      ...OPEN_WINDOW,
      embedAllowedOrigins: [],
    });
    const before = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
    });
    await updateGameAccess(creatorId, gameId, {
      accessMode: "PASSWORD",
      ...OPEN_WINDOW,
      embedAllowedOrigins: ["https://school.example.com"],
    });
    const after = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(after.accessPasswordHash).toBe(before.accessPasswordHash);
    expect(after.embedAllowedOrigins).toEqual(["https://school.example.com"]);
  });

  it("auto-generates a code on first switch to ACCESS_CODE and keeps it after", async () => {
    const { creatorId, gameId } = await createGameWithQuestions();
    const first = await updateGameAccess(creatorId, gameId, {
      accessMode: "ACCESS_CODE",
      ...OPEN_WINDOW,
      embedAllowedOrigins: [],
    });
    expect(first.accessCode).toMatch(/^[A-Z2-9]{6}$/);

    const second = await updateGameAccess(creatorId, gameId, {
      accessMode: "ACCESS_CODE",
      ...OPEN_WINDOW,
      embedAllowedOrigins: [],
    });
    expect(second.accessCode).toBe(first.accessCode);
  });

  it("keeps secrets when switching back to PUBLIC (lossless toggle)", async () => {
    const { creatorId, gameId } = await createGameWithQuestions();
    const withCode = await updateGameAccess(creatorId, gameId, {
      accessMode: "ACCESS_CODE",
      ...OPEN_WINDOW,
      embedAllowedOrigins: [],
    });
    await updateGameAccess(creatorId, gameId, {
      accessMode: "PUBLIC",
      ...OPEN_WINDOW,
      embedAllowedOrigins: [],
    });
    const back = await updateGameAccess(creatorId, gameId, {
      accessMode: "ACCESS_CODE",
      ...OPEN_WINDOW,
      embedAllowedOrigins: [],
    });
    expect(back.accessCode).toBe(withCode.accessCode);
  });

  it("rejects an availability window that closes before it opens", async () => {
    const { creatorId, gameId } = await createGameWithQuestions();
    await expect(
      updateGameAccess(creatorId, gameId, {
        accessMode: "PUBLIC",
        availableFrom: new Date("2026-08-01T00:00:00Z"),
        availableUntil: new Date("2026-07-01T00:00:00Z"),
        embedAllowedOrigins: [],
      }),
    ).rejects.toMatchObject({ code: "UNPROCESSABLE" });
  });

  it("refuses updates from a non-owner", async () => {
    const { gameId } = await createGameWithQuestions();
    const stranger = await prisma.creator.create({
      data: {
        email: "stranger@example.com",
        name: "Stranger",
        passwordHash: "irrelevant",
      },
    });
    await expect(
      updateGameAccess(stranger.id, gameId, {
        accessMode: "PUBLIC",
        ...OPEN_WINDOW,
        embedAllowedOrigins: [],
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("regenerateGameAccessCode", () => {
  it("rotates the code so the old one stops matching", async () => {
    const { creatorId, gameId } = await createGameWithQuestions();
    const first = await updateGameAccess(creatorId, gameId, {
      accessMode: "ACCESS_CODE",
      ...OPEN_WINDOW,
      embedAllowedOrigins: [],
    });
    const rotated = await regenerateGameAccessCode(creatorId, gameId);
    expect(rotated.accessCode).toMatch(/^[A-Z2-9]{6}$/);
    const game = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(game.accessCode).toBe(rotated.accessCode);
    // Astronomically unlikely to collide; if this ever flakes, buy a lottery ticket.
    expect(rotated.accessCode).not.toBe(first.accessCode);
  });
});
