import { z } from "zod";

import {
  DEFAULT_MECHANICS,
  DEFAULT_THEME_CONFIG,
  mapConfigSchema,
  mechanicsSchema,
  themeConfigSchema,
} from "@/modules/games/customization";
import { encounterConfigSchema } from "@/modules/games/encounter";
import { videoConfigSchema } from "@/modules/games/video";
import {
  QUESTION_TYPES,
  questionAudioSchema,
  questionContentSchema,
  questionImageSchema,
} from "@/modules/questions/content-schemas";

/**
 * The immutable, self-contained snapshot of a published game. Stored on
 * GameVersion.definition; the learner runtime reads ONLY this (never draft
 * tables). schemaVersion gates shape migrations — v1 (flattened MCQ-only
 * questions) is upgraded in memory by loadDefinition.
 *
 * SECURITY: contains correct answers and explanations — never serialize it
 * to the browser. The runtime derives a PlayerGameView first (player-view.ts).
 */

export const compiledQuestionSchema = z
  .object({
    questionId: z.string().min(1),
    questionVersionId: z.string().min(1),
    versionNumber: z.number().int().min(1),
    type: z.enum(QUESTION_TYPES),
    stem: z.string().min(1),
    explanation: z.string().nullable(),
    hint: z.string().nullable().default(null),
    difficulty: z.number().int().min(1).max(5),
    points: z.number().int().min(1),
    image: questionImageSchema.nullable().default(null),
    audio: questionAudioSchema.nullable().default(null),
    content: questionContentSchema,
  })
  .refine((q) => q.type === q.content.kind, {
    message: "compiled question type must match content kind",
    path: ["type"],
  });

export type CompiledQuestion = z.infer<typeof compiledQuestionSchema>;

export const questionActivityNodeSchema = z.object({
  /** Stable node id (copied from the draft Activity row). Responses key on it. */
  id: z.string().min(1),
  type: z.literal("QUESTION"),
  order: z.number().int().min(0),
  question: compiledQuestionSchema,
});

export type QuestionActivityNode = z.infer<typeof questionActivityNodeSchema>;

// Grows into a discriminated union as activity types are added.
export const activityNodeSchema = questionActivityNodeSchema;
export type ActivityNode = QuestionActivityNode;

export const questNodeSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  order: z.number().int().min(0),
  xpReward: z.number().int().min(0),
  // Defaults keep pre-P3 snapshots (no encounter field) loading unchanged.
  encounter: encounterConfigSchema.default({
    questionCount: null,
    requiredCorrect: null,
    maxAttempts: 1,
    enemy: null,
  }),
  // Optional video lesson (P6). Null on pre-P6 snapshots.
  video: videoConfigSchema.nullable().default(null),
  activities: z.array(activityNodeSchema).min(1),
});

export type QuestNode = z.infer<typeof questNodeSchema>;

export const chapterNodeSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  order: z.number().int().min(0),
  quests: z.array(questNodeSchema).min(1),
});

export type ChapterNode = z.infer<typeof chapterNodeSchema>;

export const gameDefinitionSchema = z.object({
  schemaVersion: z.literal(2),
  game: z.object({
    gameId: z.string().min(1),
    title: z.string().min(1),
    slug: z.string().min(1),
    subject: z.string().min(1),
    audience: z.string().min(1),
    description: z.string(),
    themeKey: z.string().min(1),
    // Defaults keep pre-P4 snapshots loading unchanged.
    themeConfig: themeConfigSchema.default(DEFAULT_THEME_CONFIG),
    map: mapConfigSchema.nullable().default(null),
    mechanics: mechanicsSchema.default(DEFAULT_MECHANICS),
  }),
  totals: z.object({
    chapters: z.number().int().min(1),
    quests: z.number().int().min(1),
    activities: z.number().int().min(1),
    maxScore: z.number().int().min(0),
    maxXp: z.number().int().min(0),
  }),
  chapters: z.array(chapterNodeSchema).min(1),
});

export type GameDefinition = z.infer<typeof gameDefinitionSchema>;

// ---------------------------------------------------------------------------
// v1 → v2 upgrade
// ---------------------------------------------------------------------------

/**
 * Schema v1 flattened MCQ_SINGLE fields onto the question node
 * (options/correctOptionId/shuffleOptions at the top level, no image).
 * Published v1 snapshots are immutable rows, so they are upgraded here,
 * in memory, on every load.
 */
const v1QuestionShape = z.object({
  questionId: z.string(),
  questionVersionId: z.string(),
  versionNumber: z.number(),
  type: z.literal("MCQ_SINGLE"),
  stem: z.string(),
  explanation: z.string().nullable(),
  difficulty: z.number(),
  points: z.number(),
  options: z.array(z.object({ id: z.string(), text: z.string() })),
  correctOptionId: z.string(),
  shuffleOptions: z.boolean(),
});

function upgradeV1(raw: Record<string, unknown>): unknown {
  const upgradeQuestion = (question: unknown): unknown => {
    const q = v1QuestionShape.parse(question);
    return {
      questionId: q.questionId,
      questionVersionId: q.questionVersionId,
      versionNumber: q.versionNumber,
      type: q.type,
      stem: q.stem,
      explanation: q.explanation,
      difficulty: q.difficulty,
      points: q.points,
      image: null,
      content: {
        kind: "MCQ_SINGLE",
        options: q.options,
        correctOptionId: q.correctOptionId,
        shuffleOptions: q.shuffleOptions,
      },
    };
  };

  const chapters = (raw.chapters as Record<string, unknown>[]).map(
    (chapter) => ({
      ...chapter,
      quests: (chapter.quests as Record<string, unknown>[]).map((quest) => ({
        ...quest,
        activities: (quest.activities as Record<string, unknown>[]).map(
          (activity) => ({
            ...activity,
            question: upgradeQuestion(activity.question),
          }),
        ),
      })),
    }),
  );

  return { ...raw, schemaVersion: 2, chapters };
}

/** Parse a stored snapshot at the read boundary — never blind-cast JSONB. */
export function loadDefinition(raw: unknown): GameDefinition {
  const record = raw as Record<string, unknown> | null;
  if (record && record.schemaVersion === 1) {
    return gameDefinitionSchema.parse(upgradeV1(record));
  }
  return gameDefinitionSchema.parse(raw);
}

// ---------------------------------------------------------------------------
// Traversal helpers
// ---------------------------------------------------------------------------

export function* iterateActivities(
  definition: GameDefinition,
): Generator<{ chapter: ChapterNode; quest: QuestNode; activity: ActivityNode }> {
  for (const chapter of definition.chapters) {
    for (const quest of chapter.quests) {
      for (const activity of quest.activities) {
        yield { chapter, quest, activity };
      }
    }
  }
}

export function findActivityNode(
  definition: GameDefinition,
  activityNodeId: string,
): { quest: QuestNode; activity: ActivityNode } | null {
  for (const { quest, activity } of iterateActivities(definition)) {
    if (activity.id === activityNodeId) {
      return { quest, activity };
    }
  }
  return null;
}
