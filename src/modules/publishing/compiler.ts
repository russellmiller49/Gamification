import {
  parseMapConfig,
  parseMechanics,
  parseThemeConfig,
} from "@/modules/games/customization";
import { parseEncounterConfig } from "@/modules/games/encounter";
import { parseVideoConfig } from "@/modules/games/video";
import {
  gameDefinitionSchema,
  type GameDefinition,
} from "@/modules/publishing/definition";
import type { QuestionSnapshot } from "@/modules/questions/content-schemas";

/**
 * Inputs the compiler needs, kept structural (no Prisma types) so it stays a
 * pure, unit-testable function.
 */
export interface CompileGameInput {
  game: {
    id: string;
    title: string;
    slug: string;
    subject: string;
    audience: string;
    description: string;
    themeKey: string;
    themeConfig?: unknown;
    mapConfig?: unknown;
    mechanics?: unknown;
  };
  chapters: {
    id: string;
    title: string;
    description: string;
    orderIndex: number;
    quests: {
      id: string;
      title: string;
      description: string;
      orderIndex: number;
      xpReward: number;
      encounterConfig?: unknown;
      videoConfig?: unknown;
      activities: {
        id: string;
        type: string;
        orderIndex: number;
        questionId: string | null;
      }[];
    }[];
  }[];
  /** questionId → the QuestionVersion frozen for this publish. */
  questionVersions: Map<
    string,
    { questionVersionId: string; versionNumber: number; snapshot: QuestionSnapshot }
  >;
}

const byOrder = <T extends { orderIndex: number }>(a: T, b: T) =>
  a.orderIndex - b.orderIndex;

/**
 * Compiles a validated draft graph into an immutable GameDefinition.
 * Deterministic: same input always yields the same snapshot. The final
 * schema parse is the last line of defense — a compiler bug fails the
 * publish instead of corrupting the live game.
 */
export function compileGameDefinition(input: CompileGameInput): GameDefinition {
  const chapters = [...input.chapters]
    .sort(byOrder)
    .map((chapter, chapterOrder) => ({
      id: chapter.id,
      title: chapter.title,
      description: chapter.description,
      order: chapterOrder,
      quests: [...chapter.quests].sort(byOrder).map((quest, questOrder) => ({
        id: quest.id,
        title: quest.title,
        description: quest.description,
        order: questOrder,
        xpReward: quest.xpReward,
        encounter: parseEncounterConfig(quest.encounterConfig),
        video: parseVideoConfig(quest.videoConfig),
        activities: [...quest.activities]
          .sort(byOrder)
          .filter(
            (activity) => activity.type === "QUESTION" && activity.questionId,
          )
          .map((activity, activityOrder) => {
            const questionId = activity.questionId as string;
            const version = input.questionVersions.get(questionId);
            if (!version) {
              throw new Error(
                `compile invariant: no QuestionVersion for question ${questionId}`,
              );
            }
            return {
              id: activity.id,
              type: "QUESTION" as const,
              order: activityOrder,
              question: {
                questionId,
                questionVersionId: version.questionVersionId,
                versionNumber: version.versionNumber,
                type: version.snapshot.type,
                stem: version.snapshot.stem,
                explanation: version.snapshot.explanation,
                hint: version.snapshot.hint,
                difficulty: version.snapshot.difficulty,
                points: version.snapshot.points,
                image: version.snapshot.image,
                audio: version.snapshot.audio,
                content: version.snapshot.content,
              },
            };
          }),
      })),
    }))
    // Empty quests/chapters are publish-blocked, but stay defensive so the
    // schema's min(1) fails loudly rather than silently shipping them.
    .map((chapter) => ({
      ...chapter,
      quests: chapter.quests.filter((quest) => quest.activities.length > 0),
    }))
    .filter((chapter) => chapter.quests.length > 0);

  const allQuests = chapters.flatMap((chapter) => chapter.quests);
  const allActivities = allQuests.flatMap((quest) => quest.activities);

  const definition: GameDefinition = {
    schemaVersion: 2,
    game: {
      gameId: input.game.id,
      title: input.game.title,
      slug: input.game.slug,
      subject: input.game.subject,
      audience: input.game.audience,
      description: input.game.description,
      themeKey: input.game.themeKey,
      themeConfig: parseThemeConfig(input.game.themeConfig),
      map: parseMapConfig(input.game.mapConfig),
      mechanics: parseMechanics(input.game.mechanics),
    },
    totals: {
      chapters: chapters.length,
      quests: allQuests.length,
      activities: allActivities.length,
      maxScore: allActivities.reduce(
        (sum, activity) => sum + activity.question.points,
        0,
      ),
      maxXp: allQuests.reduce((sum, quest) => sum + quest.xpReward, 0),
    },
    chapters,
  };

  return gameDefinitionSchema.parse(definition);
}
