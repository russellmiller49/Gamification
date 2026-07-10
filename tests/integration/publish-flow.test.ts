import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { createGame } from "@/modules/games/service";
import { loadDefinition } from "@/modules/publishing/definition";
import { publishGame } from "@/modules/publishing/service";
import {
  createGameWithQuestions,
  createTestCreator,
  truncateAll,
} from "./helpers/db";

beforeEach(async () => {
  await truncateAll();
});

describe("publish flow", () => {
  it("blocks publishing a game without questions", async () => {
    const creator = await createTestCreator();
    const game = await createGame(creator.id, {
      title: "Empty Game",
      subject: "None",
      audience: "Nobody",
      description: "",
      themeKey: "classic",
    });

    const result = await publishGame(creator.id, game.id);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((issue) => issue.code)).toContain(
        "NO_QUESTIONS",
      );
    }
    const reloaded = await prisma.game.findUniqueOrThrow({
      where: { id: game.id },
    });
    expect(reloaded.status).toBe("DRAFT");
    expect(reloaded.currentVersionId).toBeNull();
  });

  it("publishes a valid game: version 1, snapshot parses, questions frozen", async () => {
    const { creatorId, gameId, questionIds } = await createGameWithQuestions();

    const result = await publishGame(creatorId, gameId);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.versionNumber).toBe(1);
    expect(result.playUrl).toMatch(/\/play\//);

    const game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { currentVersion: true },
    });
    expect(game.status).toBe("PUBLISHED");
    expect(game.currentVersion?.versionNumber).toBe(1);

    const definition = loadDefinition(game.currentVersion!.definition);
    expect(definition.totals.activities).toBe(2);
    expect(definition.totals.maxScore).toBe(25);

    for (const questionId of questionIds) {
      const versions = await prisma.questionVersion.findMany({
        where: { questionId },
      });
      expect(versions).toHaveLength(1);
      expect(versions[0]!.versionNumber).toBe(1);
    }

    const audit = await prisma.auditLog.findMany({
      where: { action: "game.publish", entityId: gameId },
    });
    expect(audit).toHaveLength(1);
  });

  it("republishing without edits reuses question versions", async () => {
    const { creatorId, gameId, questionIds } = await createGameWithQuestions();
    await publishGame(creatorId, gameId);
    const second = await publishGame(creatorId, gameId);

    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.versionNumber).toBe(2);
    }
    // No content change → still exactly one QuestionVersion per question.
    for (const questionId of questionIds) {
      const versions = await prisma.questionVersion.findMany({
        where: { questionId },
      });
      expect(versions).toHaveLength(1);
    }
  });

  it("refuses to publish another creator's game", async () => {
    const { gameId } = await createGameWithQuestions();
    const outsider = await prisma.creator.create({
      data: {
        email: "outsider@example.com",
        name: "Outsider",
        passwordHash: "x",
      },
    });
    await expect(publishGame(outsider.id, gameId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
