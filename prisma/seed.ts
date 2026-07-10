import "dotenv/config";

import { randomBytes } from "node:crypto";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";
import { contentHash } from "../src/lib/hash";
import { createId } from "../src/lib/ids";
import { slugify, withSuffix } from "../src/lib/slug";
import { hashPassword } from "../src/modules/auth/password";
import {
  mcqSingleContentSchema,
  type McqSingleContent,
} from "../src/modules/questions/content-schemas";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to seed the database");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

function buildMcqContent(input: {
  options: string[];
  correctIndex: number;
}): McqSingleContent {
  const options = input.options.map((text) => ({ id: createId(), text }));
  const correct = options[input.correctIndex];
  if (!correct) {
    throw new Error("correctIndex out of range");
  }
  return mcqSingleContentSchema.parse({
    kind: "MCQ_SINGLE",
    options,
    correctOptionId: correct.id,
    shuffleOptions: true,
  });
}

async function main(): Promise<void> {
  const email = process.env.SEED_CREATOR_EMAIL ?? "creator@questforge.dev";
  const name = process.env.SEED_CREATOR_NAME ?? "QuestForge Creator";

  const passwordFromEnv = process.env.SEED_CREATOR_PASSWORD;
  const password =
    passwordFromEnv && passwordFromEnv.length > 0
      ? passwordFromEnv
      : randomBytes(9).toString("base64url");

  const creator = await prisma.creator.upsert({
    where: { email },
    update: { name, passwordHash: await hashPassword(password) },
    create: {
      email,
      name,
      passwordHash: await hashPassword(password),
    },
  });

  const bank = await prisma.questionBank.upsert({
    where: { creatorId_name: { creatorId: creator.id, name: "Default Bank" } },
    update: {},
    create: {
      creatorId: creator.id,
      name: "Default Bank",
      description: "Questions created directly inside games land here.",
    },
  });

  // Demo draft game — created once; re-running the seed leaves it alone.
  const existingDemo = await prisma.game.findFirst({
    where: { creatorId: creator.id, title: "Number Explorers" },
  });

  if (!existingDemo) {
    const questions = [
      {
        stem: "What is 7 + 5?",
        explanation: "Count up from 7 by 5: 8, 9, 10, 11, 12.",
        options: ["10", "11", "12", "13"],
        correctIndex: 2,
      },
      {
        stem: "Which number is even?",
        explanation: "An even number can be split into two equal whole parts.",
        options: ["3", "8", "5", "9"],
        correctIndex: 1,
      },
    ];

    await prisma.$transaction(async (tx) => {
      const baseSlug = slugify("Number Explorers");
      const slugTaken = await tx.game.findUnique({
        where: { slug: baseSlug },
        select: { id: true },
      });
      const game = await tx.game.create({
        data: {
          creatorId: creator.id,
          title: "Number Explorers",
          slug: slugTaken ? withSuffix(baseSlug) : baseSlug,
          subject: "Elementary mathematics",
          audience: "Ages 7-9",
          description:
            "A short arithmetic adventure used to demonstrate the builder.",
          themeKey: "emerald-quest",
          chapters: {
            create: {
              title: "Chapter 1",
              description: "Getting started",
              orderIndex: 0,
              quests: {
                create: {
                  title: "First Steps",
                  description: "Warm-up questions",
                  orderIndex: 0,
                  xpReward: 50,
                },
              },
            },
          },
        },
        include: { chapters: { include: { quests: true } } },
      });

      const quest = game.chapters[0]?.quests[0];
      if (!quest) {
        throw new Error("seed invariant: default quest missing");
      }

      for (const [index, q] of questions.entries()) {
        const content = buildMcqContent(q);
        const question = await tx.question.create({
          data: {
            creatorId: creator.id,
            bankId: bank.id,
            type: "MCQ_SINGLE",
            stem: q.stem,
            explanation: q.explanation,
            difficulty: 1,
            points: 10,
            content,
            status: "READY",
            contentHash: contentHash({
              type: "MCQ_SINGLE",
              stem: q.stem,
              explanation: q.explanation,
              difficulty: 1,
              points: 10,
              content,
            }),
          },
        });
        await tx.activity.create({
          data: {
            questId: quest.id,
            type: "QUESTION",
            orderIndex: index,
            questionId: question.id,
          },
        });
      }
    });
    console.log("Seeded demo draft game: Number Explorers");
  }

  console.log(`Creator account ready: ${email}`);
  if (passwordFromEnv && passwordFromEnv.length > 0) {
    console.log("Password: using SEED_CREATOR_PASSWORD from your .env");
  } else {
    console.log(`Generated password (save it now): ${password}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
