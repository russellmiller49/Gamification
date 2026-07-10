import type {
  GameDefinition,
} from "@/modules/publishing/definition";

/**
 * The ONLY game shape ever serialized to a learner's browser. Derived from
 * GameDefinition with grading data (correctOptionId, explanation) stripped.
 */
export interface PlayerQuestion {
  questionId: string;
  questionVersionId: string;
  versionNumber: number;
  type: "MCQ_SINGLE";
  stem: string;
  difficulty: number;
  points: number;
  options: { id: string; text: string }[];
}

export interface PlayerActivity {
  id: string;
  type: "QUESTION";
  order: number;
  question: PlayerQuestion;
}

export interface PlayerQuest {
  id: string;
  title: string;
  description: string;
  order: number;
  xpReward: number;
  activities: PlayerActivity[];
}

export interface PlayerChapter {
  id: string;
  title: string;
  description: string;
  order: number;
  quests: PlayerQuest[];
}

export interface PlayerGameView {
  game: GameDefinition["game"];
  totals: GameDefinition["totals"];
  chapters: PlayerChapter[];
}

/**
 * Deterministic per-session option order: the same session always sees the
 * same shuffle (stable across refreshes), while different sessions differ.
 */
function seededShuffle<T>(items: T[], seedText: string): T[] {
  let seed = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    seed ^= seedText.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const random = () => {
    // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = result[i]!;
    result[i] = result[j]!;
    result[j] = a;
  }
  return result;
}

export function toPlayerView(
  definition: GameDefinition,
  shuffleSeed: string,
): PlayerGameView {
  return {
    game: definition.game,
    totals: definition.totals,
    chapters: definition.chapters.map((chapter) => ({
      id: chapter.id,
      title: chapter.title,
      description: chapter.description,
      order: chapter.order,
      quests: chapter.quests.map((quest) => ({
        id: quest.id,
        title: quest.title,
        description: quest.description,
        order: quest.order,
        xpReward: quest.xpReward,
        activities: quest.activities.map((activity) => {
          const { question } = activity;
          const options = question.options.map((option) => ({
            id: option.id,
            text: option.text,
          }));
          return {
            id: activity.id,
            type: activity.type,
            order: activity.order,
            question: {
              questionId: question.questionId,
              questionVersionId: question.questionVersionId,
              versionNumber: question.versionNumber,
              type: question.type,
              stem: question.stem,
              difficulty: question.difficulty,
              points: question.points,
              options: question.shuffleOptions
                ? seededShuffle(options, `${shuffleSeed}:${activity.id}`)
                : options,
            },
          };
        }),
      })),
    })),
  };
}
