import { z } from "zod";

/**
 * The immutable, self-contained snapshot of a published game. Stored on
 * GameVersion.definition; the learner runtime reads ONLY this (never draft
 * tables). schemaVersion gates future shape migrations.
 *
 * SECURITY: contains correct answers and explanations — never serialize it
 * to the browser. The runtime derives a PlayerGameView first (player-view.ts).
 */

export const compiledMcqSingleSchema = z
  .object({
    questionId: z.string().min(1),
    questionVersionId: z.string().min(1),
    versionNumber: z.number().int().min(1),
    type: z.literal("MCQ_SINGLE"),
    stem: z.string().min(1),
    explanation: z.string().nullable(),
    difficulty: z.number().int().min(1).max(5),
    points: z.number().int().min(1),
    options: z
      .array(z.object({ id: z.string().min(1), text: z.string().min(1) }))
      .min(2)
      .max(8),
    correctOptionId: z.string().min(1),
    shuffleOptions: z.boolean(),
  })
  .refine((q) => q.options.some((o) => o.id === q.correctOptionId), {
    message: "correctOptionId must reference one of the options",
  });

export type CompiledMcqSingle = z.infer<typeof compiledMcqSingleSchema>;

export const questionActivityNodeSchema = z.object({
  /** Stable node id (copied from the draft Activity row). Responses key on it. */
  id: z.string().min(1),
  type: z.literal("QUESTION"),
  order: z.number().int().min(0),
  question: compiledMcqSingleSchema,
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
  schemaVersion: z.literal(1),
  game: z.object({
    gameId: z.string().min(1),
    title: z.string().min(1),
    slug: z.string().min(1),
    subject: z.string().min(1),
    audience: z.string().min(1),
    description: z.string(),
    themeKey: z.string().min(1),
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

/** Parse a stored snapshot at the read boundary — never blind-cast JSONB. */
export function loadDefinition(raw: unknown): GameDefinition {
  return gameDefinitionSchema.parse(raw);
}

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
