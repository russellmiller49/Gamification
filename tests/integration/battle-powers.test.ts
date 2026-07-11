import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { createGame, updateGameCustomization } from "@/modules/games/service";
import { updateQuest } from "@/modules/games/outline-service";
import { loadDefinition } from "@/modules/publishing/definition";
import { publishGame } from "@/modules/publishing/service";
import { createQuestion } from "@/modules/questions/service";
import {
  getSessionState,
  spendPower,
  startSession,
  submitResponse,
} from "@/modules/runtime/service";
import { createTestCreator, createTestLearner, truncateAll } from "./helpers/db";

beforeEach(async () => {
  await truncateAll();
});

/**
 * Battle-enabled game: one quest, four 4-option MCQs + one TRUE_FALSE,
 * maxAttempts 1 (so Shield is observable), boss enemy configured.
 */
async function battleFixture(
  options: { battleEnabled?: boolean; creatorEmail?: string } = {},
) {
  const creator = options.creatorEmail
    ? await prisma.creator.create({
        data: {
          email: options.creatorEmail,
          name: "Battle Creator",
          passwordHash: "not-a-real-hash",
        },
      })
    : await createTestCreator();
  const game = await createGame(creator.id, {
    title: "Battle Game",
    subject: "Testing",
    audience: "Robots",
    description: "",
    themeKey: "classic",
  });
  await updateGameCustomization(creator.id, game.id, {
    mechanics: {
      showXp: true,
      focusModeEnabled: false,
      battle: { enabled: options.battleEnabled ?? true },
      levels: { enabled: false, thresholds: [{ name: "Novice", xp: 0 }] },
    },
  });
  const quest = await prisma.quest.findFirstOrThrow({
    where: { chapter: { gameId: game.id } },
  });
  await updateQuest(creator.id, quest.id, {
    title: "Gauntlet",
    description: "",
    xpReward: 50,
    encounterConfig: {
      questionCount: null,
      requiredCorrect: null,
      maxAttempts: 1,
      enemy: {
        name: "Test Wyrm",
        bestiaryKey: "void-serpent",
        image: null,
        taunt: "Face me!",
        boss: true,
      },
    },
  });

  for (let i = 1; i <= 4; i += 1) {
    await createQuestion(creator.id, {
      gameId: game.id,
      questId: quest.id,
      stem: `MCQ ${i}`,
      explanation: "",
      hint: "",
      difficulty: 1,
      points: 10,
      tags: [],
      image: null,
      audio: null,
      typePayload: {
        kind: "MCQ_SINGLE",
        options: [
          { text: "Right" },
          { text: "Wrong A" },
          { text: "Wrong B" },
          { text: "Wrong C" },
        ],
        correctIndex: 0,
        shuffleOptions: false,
      },
    });
  }
  await createQuestion(creator.id, {
    gameId: game.id,
    questId: quest.id,
    stem: "True or false: tests are good",
    explanation: "",
    hint: "",
    difficulty: 1,
    points: 5,
    tags: [],
    image: null,
    audio: null,
    typePayload: {
      kind: "TRUE_FALSE",
      correctValue: true,
      trueLabel: "True",
      falseLabel: "False",
    },
  });

  const published = await publishGame(creator.id, game.id);
  if (!published.ok) {
    throw new Error(`fixture publish failed: ${JSON.stringify(published.issues)}`);
  }
  const stored = await prisma.game.findUniqueOrThrow({
    where: { id: game.id },
    include: { currentVersion: true },
  });
  const definition = loadDefinition(stored.currentVersion!.definition);
  const learner = await createTestLearner();
  const session = await startSession({
    slug: stored.slug,
    learnerId: learner.id,
  });

  const quest0 = definition.chapters[0]!.quests[0]!;
  const nodes = quest0.activities.map((activity) => ({
    id: activity.id,
    versionId: activity.question.questionVersionId,
    content: activity.question.content,
  }));
  return { creator, game, definition, learner, session, nodes, quest: quest0 };
}

function answerFor(
  node: { content: { kind: string } },
  correct: boolean,
): unknown {
  const content = node.content as
    | { kind: "MCQ_SINGLE"; options: { id: string }[]; correctOptionId: string }
    | { kind: "TRUE_FALSE"; correctValue: boolean };
  if (content.kind === "MCQ_SINGLE") {
    const wrong = content.options.find((o) => o.id !== content.correctOptionId)!;
    return { selectedOptionId: correct ? content.correctOptionId : wrong.id };
  }
  return { value: correct ? content.correctValue : !content.correctValue };
}

async function submit(
  fixture: Awaited<ReturnType<typeof battleFixture>>,
  nodeIndex: number,
  correct: boolean,
) {
  const node = fixture.nodes[nodeIndex]!;
  return submitResponse(fixture.session.sessionId, fixture.learner.anonymousKey, {
    idempotencyKey: crypto.randomUUID(),
    activityNodeId: node.id,
    questionVersionId: node.versionId,
    answer: answerFor(node, correct),
  });
}

describe("battle snapshot + session payload", () => {
  it("publishes battle config and starts sessions with zeroed battle progress", async () => {
    const fixture = await battleFixture();
    expect(fixture.definition.game.mechanics.battle.enabled).toBe(true);
    expect(fixture.quest.encounter.enemy).toMatchObject({
      name: "Test Wyrm",
      bestiaryKey: "void-serpent",
    });

    expect(fixture.session.progress.battle).toEqual({
      streak: 0,
      tokensEarned: 0,
      tokensSpent: 0,
      tokensAvailable: 0,
      powers: [],
    });
    const viewQuest = fixture.session.playerView.chapters[0]!.quests[0]!;
    expect(viewQuest.enemy).toMatchObject({ name: "Test Wyrm", taunt: "Face me!" });
    expect(JSON.stringify(fixture.session.playerView)).not.toContain(
      "correctOptionId",
    );
  });

  it("battle-off games return null battle and reject power spends", async () => {
    const fixture = await battleFixture({ battleEnabled: false });
    expect(fixture.session.progress.battle).toBeNull();
    const result = await submit(fixture, 0, true);
    expect(result.battle).toBeNull();
    await expect(
      spendPower(fixture.session.sessionId, fixture.learner.anonymousKey, {
        idempotencyKey: crypto.randomUUID(),
        kind: "SHIELD",
        activityNodeId: fixture.nodes[1]!.id,
      }),
    ).rejects.toMatchObject({ code: "UNPROCESSABLE" });
  });
});

describe("token earning", () => {
  it("awards a token every 2 consecutive first-attempt corrects", async () => {
    const fixture = await battleFixture();
    const first = await submit(fixture, 0, true);
    expect(first.battle).toMatchObject({ streak: 1, tokensEarned: 0 });
    const second = await submit(fixture, 1, true);
    expect(second.battle).toMatchObject({
      streak: 2,
      tokensEarned: 1,
      tokensAvailable: 1,
    });
  });

  it("a wrong first attempt resets the streak", async () => {
    const fixture = await battleFixture();
    await submit(fixture, 0, true);
    const wrong = await submit(fixture, 1, false);
    expect(wrong.battle).toMatchObject({ streak: 0, tokensEarned: 0 });
  });
});

describe("50/50", () => {
  it("eliminates only wrong options, replays idempotently, and is single-use per node", async () => {
    const fixture = await battleFixture();
    await submit(fixture, 0, true);
    await submit(fixture, 1, true); // 1 token

    const target = fixture.nodes[2]!;
    const content = target.content as {
      kind: "MCQ_SINGLE";
      correctOptionId: string;
      options: { id: string }[];
    };
    const key = crypto.randomUUID();
    const spend = await spendPower(
      fixture.session.sessionId,
      fixture.learner.anonymousKey,
      { idempotencyKey: key, kind: "FIFTY_FIFTY", activityNodeId: target.id },
    );
    expect(spend.replayed).toBe(false);
    if (spend.effect.kind !== "FIFTY_FIFTY") {
      throw new Error("expected FIFTY_FIFTY effect");
    }
    // 4 options → 2 eliminated, never the correct one, one wrong left.
    expect(spend.effect.eliminatedOptionIds).toHaveLength(2);
    expect(spend.effect.eliminatedOptionIds).not.toContain(content.correctOptionId);
    expect(spend.battle.tokensAvailable).toBe(0);

    // Idempotent replay returns the identical frozen eliminations.
    const replay = await spendPower(
      fixture.session.sessionId,
      fixture.learner.anonymousKey,
      { idempotencyKey: key, kind: "FIFTY_FIFTY", activityNodeId: target.id },
    );
    expect(replay.replayed).toBe(true);
    if (replay.effect.kind !== "FIFTY_FIFTY") {
      throw new Error("expected FIFTY_FIFTY effect");
    }
    expect(replay.effect.eliminatedOptionIds).toEqual(
      spend.effect.eliminatedOptionIds,
    );

    // Earn another token, then a SECOND 50/50 on the same node conflicts.
    await submit(fixture, 2, true);
    await submit(fixture, 3, true);
    await expect(
      spendPower(fixture.session.sessionId, fixture.learner.anonymousKey, {
        idempotencyKey: crypto.randomUUID(),
        kind: "FIFTY_FIFTY",
        activityNodeId: target.id,
      }),
    ).rejects.toMatchObject({ code: "UNPROCESSABLE" }); // node already resolved
  });

  it("rejects spends without tokens and on ineligible question types", async () => {
    const fixture = await battleFixture();
    await expect(
      spendPower(fixture.session.sessionId, fixture.learner.anonymousKey, {
        idempotencyKey: crypto.randomUUID(),
        kind: "FIFTY_FIFTY",
        activityNodeId: fixture.nodes[0]!.id,
      }),
    ).rejects.toMatchObject({ code: "UNPROCESSABLE" });

    await submit(fixture, 0, true);
    await submit(fixture, 1, true); // 1 token
    await expect(
      spendPower(fixture.session.sessionId, fixture.learner.anonymousKey, {
        idempotencyKey: crypto.randomUUID(),
        kind: "FIFTY_FIFTY",
        activityNodeId: fixture.nodes[4]!.id, // TRUE_FALSE
      }),
    ).rejects.toMatchObject({ code: "UNPROCESSABLE" });
  });
});

describe("shield", () => {
  it("grants exactly one extra attempt and survives resume", async () => {
    const fixture = await battleFixture();
    await submit(fixture, 0, true);
    await submit(fixture, 1, true); // 1 token

    const target = fixture.nodes[2]!;
    const shield = await spendPower(
      fixture.session.sessionId,
      fixture.learner.anonymousKey,
      {
        idempotencyKey: crypto.randomUUID(),
        kind: "SHIELD",
        activityNodeId: target.id,
      },
    );
    expect(shield.effect).toMatchObject({ kind: "SHIELD", extraAttempts: 1 });

    // maxAttempts 1 + shield: the first wrong answer leaves a retry.
    const wrong = await submit(fixture, 2, false);
    expect(wrong.canRetry).toBe(true);
    expect(wrong.attemptsRemaining).toBe(1);
    expect(wrong.reveal).toBeNull(); // still withheld during retries

    // Resume mid-shield: the node reads unresolved, the spend is present.
    const resumed = await getSessionState(
      fixture.session.sessionId,
      fixture.learner.anonymousKey,
    );
    const answeredEntry = resumed.progress.answered.find(
      (entry) => entry.activityNodeId === target.id,
    );
    expect(answeredEntry).toMatchObject({ resolved: false, attempts: 1 });
    expect(resumed.progress.battle?.powers).toContainEqual(
      expect.objectContaining({ activityNodeId: target.id, kind: "SHIELD" }),
    );

    // The granted retry works; a third attempt does not exist.
    const retry = await submit(fixture, 2, false);
    expect(retry.attemptNumber).toBe(2);
    expect(retry.canRetry).toBe(false);
    await expect(submit(fixture, 2, false)).rejects.toMatchObject({
      code: "ALREADY_ANSWERED",
    });
  });

  it("cannot shield an already-resolved question", async () => {
    const fixture = await battleFixture();
    await submit(fixture, 0, true);
    await submit(fixture, 1, true); // 1 token
    await expect(
      spendPower(fixture.session.sessionId, fixture.learner.anonymousKey, {
        idempotencyKey: crypto.randomUUID(),
        kind: "SHIELD",
        activityNodeId: fixture.nodes[0]!.id, // answered correctly already
      }),
    ).rejects.toMatchObject({ code: "UNPROCESSABLE" });
  });
});

describe("skip", () => {
  it("records the spend and rejects skipping the only open question", async () => {
    const fixture = await battleFixture();
    await submit(fixture, 0, true);
    await submit(fixture, 1, true); // 1 token

    const skip = await spendPower(
      fixture.session.sessionId,
      fixture.learner.anonymousKey,
      {
        idempotencyKey: crypto.randomUUID(),
        kind: "SKIP",
        activityNodeId: fixture.nodes[2]!.id,
      },
    );
    expect(skip.effect).toEqual({ kind: "SKIP" });
    expect(skip.battle.tokensSpent).toBe(1);

    // Resolve everything but node 4; earn another token along the way.
    await submit(fixture, 2, true);
    await submit(fixture, 3, true);
    await expect(
      spendPower(fixture.session.sessionId, fixture.learner.anonymousKey, {
        idempotencyKey: crypto.randomUUID(),
        kind: "SKIP",
        activityNodeId: fixture.nodes[4]!.id, // the only open node left
      }),
    ).rejects.toMatchObject({ code: "UNPROCESSABLE" });
  });
});

describe("scoring invariance", () => {
  it("powers never change the score of identical answers", async () => {
    // Control run: no powers.
    const control = await battleFixture();
    for (let i = 0; i < 5; i += 1) {
      await submit(control, i, i !== 2); // node 2 wrong, rest correct
    }
    const controlState = await getSessionState(
      control.session.sessionId,
      control.learner.anonymousKey,
    );

    // Power run: same answers, with a 50/50 on node 3 and a skip on node 2.
    const powered = await battleFixture({
      creatorEmail: "battle-creator-2@example.com",
    });
    await submit(powered, 0, true);
    await submit(powered, 1, true); // 1 token
    await spendPower(powered.session.sessionId, powered.learner.anonymousKey, {
      idempotencyKey: crypto.randomUUID(),
      kind: "SKIP",
      activityNodeId: powered.nodes[2]!.id,
    });
    await submit(powered, 3, true);
    await submit(powered, 4, true); // second token earned
    await spendPower(powered.session.sessionId, powered.learner.anonymousKey, {
      idempotencyKey: crypto.randomUUID(),
      kind: "FIFTY_FIFTY",
      activityNodeId: powered.nodes[2]!.id,
    });
    await submit(powered, 2, false); // come back to the skipped node, still wrong
    const poweredState = await getSessionState(
      powered.session.sessionId,
      powered.learner.anonymousKey,
    );

    expect(poweredState.progress.score).toBe(controlState.progress.score);
    expect(poweredState.progress.xpEarned).toBe(controlState.progress.xpEarned);
    expect(poweredState.progress.completed).toBe(true);
    expect(controlState.progress.completed).toBe(true);
  });
});
