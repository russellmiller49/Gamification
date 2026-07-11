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
import type { AuthorContent } from "../src/modules/questions/schemas";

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

  // Multi-type science showcase — created and PUBLISHED once via the real
  // services, so a fresh install has a playable game with every type.
  const existingScience = await prisma.game.findFirst({
    where: { creatorId: creator.id, title: "Orbit Lab" },
  });
  if (!existingScience) {
    const { createGame } = await import("../src/modules/games/service");
    const { createQuestion } = await import("../src/modules/questions/service");
    const { publishGame } = await import("../src/modules/publishing/service");
    const { createChapter, createQuest, updateChapter, updateQuest } =
      await import("../src/modules/games/outline-service");

    const game = await createGame(creator.id, {
      title: "Orbit Lab",
      subject: "General science",
      audience: "Curious minds",
      description:
        "A space-themed tour of every question type QuestForge supports.",
      themeKey: "deep-space",
    });

    // Structure: two chapters, the second quest clears early at 2 correct.
    const defaultChapter = await prisma.chapter.findFirstOrThrow({
      where: { gameId: game.id },
    });
    const launchQuest = await prisma.quest.findFirstOrThrow({
      where: { chapterId: defaultChapter.id },
    });
    await updateChapter(creator.id, defaultChapter.id, {
      title: "Launch Pad",
      description: "Systems check before departure.",
    });
    await updateQuest(creator.id, launchQuest.id, {
      title: "Systems Check",
      description: "Four quick checks across the basics.",
      xpReward: 40,
      encounterConfig: {
        questionCount: null,
        requiredCorrect: null,
        maxAttempts: 1,
        enemy: {
          name: null, // creature default: "Gloop the Slime"
          bestiaryKey: "gloop",
          image: null,
          taunt: "Beep boop. Your systems will fail!",
          boss: false,
        },
      },
    });
    const deepSpace = await createChapter(creator.id, game.id, "Deep Space");
    await updateChapter(creator.id, deepSpace.id, {
      title: "Deep Space",
      description: "Specimens and star charts.",
    });
    const labQuest = await createQuest(creator.id, deepSpace.id, "Specimen Lab");
    await updateQuest(creator.id, labQuest.id, {
      title: "Specimen Lab",
      description: "Clear the lab with two correct analyses.",
      xpReward: 60,
      // Two tries per question: retries showcase (first attempt scores).
      // Boss battle: requiredCorrect doubles as the boss's HP.
      encounterConfig: {
        questionCount: null,
        requiredCorrect: 2,
        maxAttempts: 2,
        enemy: {
          name: "Nebula Leviathan",
          bestiaryKey: "void-serpent",
          image: null,
          taunt: "No specimen escapes my lab…",
          boss: true,
        },
      },
    });

    const questions: {
      stem: string;
      explanation: string;
      hint?: string;
      quest?: "lab";
      points: number;
      typePayload: AuthorContent;
    }[] = [
      {
        stem: "Which gas do plants absorb from the atmosphere?",
        explanation: "Photosynthesis converts $CO_2$ and water into glucose.",
        points: 10,
        typePayload: {
          kind: "MCQ_SINGLE",
          options: [
            { text: "Carbon dioxide" },
            { text: "Oxygen" },
            { text: "Nitrogen" },
            { text: "Helium" },
          ],
          correctIndex: 0,
          shuffleOptions: true,
        },
      },
      {
        stem: "Which of these are rocky planets?",
        explanation: "Mercury, Venus, Earth, and Mars are the rocky planets.",
        points: 10,
        typePayload: {
          kind: "MCQ_MULTI",
          options: [
            { text: "Mercury" },
            { text: "Venus" },
            { text: "Jupiter" },
            { text: "Neptune" },
          ],
          correctIndexes: [0, 1],
          shuffleOptions: true,
          partialCredit: true,
        },
      },
      {
        stem: "Light travels faster than sound.",
        explanation:
          "Light: ~300,000 km/s. Sound in air: ~343 m/s. Hence lightning before thunder.",
        points: 5,
        typePayload: {
          kind: "TRUE_FALSE",
          correctValue: true,
          trueLabel: "Fact",
          falseLabel: "Myth",
        },
      },
      {
        stem: "At what temperature does water boil at sea level (in °C)?",
        explanation: "100 °C at one standard atmosphere.",
        hint: "It is a nice round number on the Celsius scale.",
        points: 10,
        typePayload: {
          kind: "NUMERIC",
          correctValue: 100,
          tolerance: 1,
          toleranceType: "absolute",
          unitLabel: "°C",
        },
      },
      {
        // 4-option MCQ in the boss quest so the 50/50 power has a target.
        stem: "Which planet has the strongest surface gravity?",
        explanation: "Jupiter's gravity is about 2.4 times Earth's.",
        hint: "It is also the largest planet.",
        quest: "lab",
        points: 10,
        typePayload: {
          kind: "MCQ_SINGLE",
          options: [
            { text: "Jupiter" },
            { text: "Earth" },
            { text: "Neptune" },
            { text: "Mars" },
          ],
          correctIndex: 0,
          shuffleOptions: true,
        },
      },
      {
        stem: "What is the chemical symbol for gold?",
        explanation: "From the Latin *aurum*.",
        hint: "Think of the Latin name, *aurum*.",
        quest: "lab",
        points: 5,
        typePayload: {
          kind: "SHORT_TEXT",
          acceptedAnswers: ["Au"],
          caseSensitive: false,
        },
      },
      {
        stem: "Order the inner planets from closest to farthest from the sun.",
        explanation: "Mercury → Venus → Earth → Mars.",
        quest: "lab",
        points: 15,
        typePayload: {
          kind: "ORDERING",
          items: [
            { text: "Mercury" },
            { text: "Venus" },
            { text: "Earth" },
            { text: "Mars" },
          ],
        },
      },
      {
        stem: "Match each organ to its primary function.",
        explanation: "",
        quest: "lab",
        points: 15,
        typePayload: {
          kind: "MATCHING",
          pairs: [
            { left: "Heart", right: "Pumps blood" },
            { left: "Lungs", right: "Gas exchange" },
            { left: "Kidneys", right: "Filter blood" },
          ],
          partialCredit: true,
        },
      },
    ];

    for (const question of questions) {
      await createQuestion(creator.id, {
        gameId: game.id,
        questId: question.quest === "lab" ? labQuest.id : launchQuest.id,
        stem: question.stem,
        explanation: question.explanation,
        hint: question.hint ?? "",
        difficulty: 2,
        points: question.points,
        tags: ["science"],
        image: null,
        audio: null,
        typePayload: question.typePayload,
      });
    }

    // P6 video lesson: a short pre-flight briefing plays when the learner
    // enters Systems Check, pausing at two checkpoints to ask the first two
    // questions before resuming. The clip + captions are original seed assets.
    {
      const { uploadMedia } = await import("../src/modules/media/service");
      const { readFileSync } = await import("node:fs");
      const { join } = await import("node:path");
      const assetsDir = join(process.cwd(), "prisma", "seed-assets");
      const lessonVideo = await uploadMedia(creator.id, {
        kind: "VIDEO",
        fileName: "orbit-lab-briefing.mp4",
        mimeType: "video/mp4",
        bytes: readFileSync(join(assetsDir, "orbit-lab-briefing.mp4")),
      });
      const lessonCaptions = await uploadMedia(creator.id, {
        kind: "CAPTIONS",
        fileName: "orbit-lab-briefing.vtt",
        mimeType: "text/vtt",
        bytes: readFileSync(join(assetsDir, "orbit-lab-briefing.vtt")),
      });
      const launchActivities = await prisma.activity.findMany({
        where: { questId: launchQuest.id },
        orderBy: { orderIndex: "asc" },
        select: { id: true },
      });
      await updateQuest(creator.id, launchQuest.id, {
        title: "Systems Check",
        description: "Watch the pre-flight briefing, then run the checks.",
        xpReward: 40,
        encounterConfig: {
          questionCount: null,
          requiredCorrect: null,
          maxAttempts: 1,
          enemy: {
            name: null,
            bestiaryKey: "gloop",
            image: null,
            taunt: "Beep boop. Your systems will fail!",
            boss: false,
          },
        },
        videoConfig: {
          assetId: lessonVideo.id,
          captionsAssetId: lessonCaptions.id,
          transcript:
            "Welcome to the Orbit Lab pre-flight briefing. Step one: the fuel " +
            "check — a green readout means the tanks are go for launch. Step " +
            "two: the launch window — when it opens, count down from ten and " +
            "lift off.",
          checkpoints: [
            ...(launchActivities[0]
              ? [{ activityId: launchActivities[0].id, timeSeconds: 6 }]
              : []),
            ...(launchActivities[1]
              ? [{ activityId: launchActivities[1].id, timeSeconds: 12 }]
              : []),
          ],
        },
      });
    }

    // Visual quest map (generated SVG uploaded to object storage), theme
    // overrides, and mechanics (levels + focus mode) — the P4 showcase.
    const { uploadImage } = await import("../src/modules/media/service");
    const { updateGameCustomization } = await import(
      "../src/modules/games/service"
    );
    const mapSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450">
  <rect width="800" height="450" fill="#0b1026"/>
  <circle cx="120" cy="80" r="2" fill="#e2e8f0"/><circle cx="300" cy="40" r="1.5" fill="#e2e8f0"/>
  <circle cx="520" cy="90" r="2" fill="#e2e8f0"/><circle cx="700" cy="60" r="1.5" fill="#e2e8f0"/>
  <circle cx="240" cy="300" r="2" fill="#e2e8f0"/><circle cx="640" cy="330" r="1.5" fill="#e2e8f0"/>
  <path d="M 200 270 C 320 180 480 220 560 160" stroke="#38bdf8" stroke-width="3" stroke-dasharray="8 8" fill="none"/>
  <circle cx="200" cy="270" r="46" fill="#16a34a"/>
  <circle cx="200" cy="270" r="46" fill="none" stroke="#bbf7d0" stroke-width="3"/>
  <ellipse cx="560" cy="160" rx="52" ry="48" fill="#7c3aed"/>
  <ellipse cx="560" cy="160" rx="70" ry="16" fill="none" stroke="#c4b5fd" stroke-width="4"/>
</svg>`;
    const mapAsset = await uploadImage(creator.id, {
      fileName: "orbit-lab-map.svg",
      mimeType: "image/svg+xml",
      bytes: Buffer.from(mapSvg, "utf-8"),
      altText: "Star map with a green launch planet and a purple ringed planet",
    });
    // NOTE: mapAsset stays in the library as 2D-map demo material, but the
    // game itself ships without a mapConfig so the 3D battle overworld
    // renders (a configured 2D image map deliberately overrides it).
    void mapAsset;
    await updateGameCustomization(creator.id, game.id, {
      themeConfig: {
        accentColor: "#38bdf8",
        backgroundColor: null,
        xpLabel: null,
        completionMessage: "Mission accomplished!",
      },
      mechanics: {
        showXp: true,
        focusModeEnabled: true,
        battle: { enabled: true },
        levels: {
          enabled: true,
          thresholds: [
            { name: "Cadet", xp: 0 },
            { name: "Pilot", xp: 40 },
            { name: "Commander", xp: 100 },
          ],
        },
      },
    });

    const published = await publishGame(creator.id, game.id);
    if (published.ok) {
      console.log(`Seeded and published demo game: Orbit Lab → ${published.playUrl}`);
    } else {
      console.warn("Orbit Lab publish failed:", published.issues);
    }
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
