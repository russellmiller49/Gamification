import { prisma } from "@/lib/prisma";
import { createGame } from "@/modules/games/service";
import { createQuestion } from "@/modules/questions/service";

/** Empties every app table between tests (single shared test database). */
export async function truncateAll(): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename != '_prisma_migrations'
  `;
  if (tables.length === 0) {
    return;
  }
  const joined = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${joined} CASCADE`);
}

export async function createTestCreator() {
  return prisma.creator.create({
    data: {
      email: "test-creator@example.com",
      name: "Test Creator",
      passwordHash: "not-a-real-hash",
    },
  });
}

export interface TestGameFixture {
  creatorId: string;
  gameId: string;
  questionIds: string[];
}

/** Creator + game + two MCQ questions, via the real services. */
export async function createGameWithQuestions(): Promise<TestGameFixture> {
  const creator = await createTestCreator();
  const game = await createGame(creator.id, {
    title: "Integration Test Game",
    subject: "Testing",
    audience: "Robots",
    description: "A game created by the integration suite.",
    themeKey: "classic",
  });

  const question1 = await createQuestion(creator.id, {
    gameId: game.id,
    stem: "What is 2 + 2?",
    explanation: "Two plus two equals four.",
    hint: "",
    difficulty: 1,
    points: 10,
    tags: [],
    image: null,
    audio: null,
    typePayload: {
      kind: "MCQ_SINGLE",
      options: [{ text: "3" }, { text: "4" }, { text: "5" }],
      correctIndex: 1,
      shuffleOptions: true,
    },
  });
  const question2 = await createQuestion(creator.id, {
    gameId: game.id,
    stem: "Which planet is closest to the sun?",
    explanation: "Mercury orbits closest to the sun.",
    hint: "",
    difficulty: 2,
    points: 15,
    tags: [],
    image: null,
    audio: null,
    typePayload: {
      kind: "MCQ_SINGLE",
      options: [{ text: "Venus" }, { text: "Mercury" }, { text: "Mars" }],
      correctIndex: 1,
      shuffleOptions: true,
    },
  });

  return {
    creatorId: creator.id,
    gameId: game.id,
    questionIds: [question1.id, question2.id],
  };
}

export async function createTestLearner() {
  return prisma.learner.create({
    data: { kind: "ANONYMOUS", anonymousKey: `test-key-${Date.now()}` },
  });
}
