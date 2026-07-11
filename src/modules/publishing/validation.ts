import { mapConfigSchema } from "@/modules/games/customization";
import { encounterConfigSchema } from "@/modules/games/encounter";
import { videoConfigSchema } from "@/modules/games/video";
import {
  questionContentSchema,
  questionAudioSchema,
  questionImageSchema,
} from "@/modules/questions/content-schemas";
import { THEMES } from "@/modules/games/themes";

export interface PublishIssue {
  path: string;
  code: string;
  message: string;
}

/** Detects the one enemy-config mistake worth a specific message. */
function enemyImageMissingAlt(rawEncounter: unknown): boolean {
  if (typeof rawEncounter !== "object" || rawEncounter === null) {
    return false;
  }
  const enemy = (rawEncounter as { enemy?: unknown }).enemy;
  if (typeof enemy !== "object" || enemy === null) {
    return false;
  }
  const image = (enemy as { image?: unknown }).image;
  if (typeof image !== "object" || image === null) {
    return false;
  }
  const altText = (image as { altText?: unknown }).altText;
  return typeof altText !== "string" || altText.trim().length === 0;
}

/**
 * Minimal structural shape the validator needs — matches the draft graph
 * loaded by getGameWithStructure, but kept structural so unit tests can
 * construct fixtures without Prisma.
 */
export interface DraftGameForValidation {
  title: string;
  subject: string;
  audience: string;
  themeKey: string;
  mapConfig?: unknown;
  chapters: {
    id: string;
    title: string;
    quests: {
      id: string;
      title: string;
      encounterConfig?: unknown;
      videoConfig?: unknown;
      activities: {
        id: string;
        type: string;
        question: {
          id: string;
          type: string;
          stem: string;
          difficulty: number;
          points: number;
          deletedAt: Date | null;
          content: unknown;
          image?: unknown;
          audio?: unknown;
        } | null;
      }[];
    }[];
  }[];
}

export function validateGameForPublish(
  game: DraftGameForValidation,
): PublishIssue[] {
  const issues: PublishIssue[] = [];
  const push = (path: string, code: string, message: string) =>
    issues.push({ path, code, message });

  if (game.title.trim().length === 0) {
    push("game.title", "MISSING_TITLE", "The game needs a title.");
  }
  if (game.subject.trim().length === 0) {
    push("game.subject", "MISSING_SUBJECT", "The game needs a subject.");
  }
  if (game.audience.trim().length === 0) {
    push("game.audience", "MISSING_AUDIENCE", "The game needs an audience.");
  }
  if (!(game.themeKey in THEMES)) {
    push("game.themeKey", "UNKNOWN_THEME", `Unknown theme "${game.themeKey}".`);
  }

  if (game.chapters.length === 0) {
    push("chapters", "NO_CHAPTERS", "Add at least one chapter.");
  }

  let questionActivityCount = 0;

  game.chapters.forEach((chapter, chapterIndex) => {
    const chapterPath = `chapters[${chapterIndex}]`;
    if (chapter.quests.length === 0) {
      push(
        chapterPath,
        "EMPTY_CHAPTER",
        `Chapter "${chapter.title}" has no quests.`,
      );
    }
    chapter.quests.forEach((quest, questIndex) => {
      const questPath = `${chapterPath}.quests[${questIndex}]`;
      if (quest.activities.length === 0) {
        push(
          questPath,
          "EMPTY_QUEST",
          `Quest "${quest.title}" has no activities. Add a question or remove the quest.`,
        );
      }
      if (quest.encounterConfig !== null && quest.encounterConfig !== undefined) {
        const encounter = encounterConfigSchema.safeParse(quest.encounterConfig);
        if (!encounter.success) {
          if (enemyImageMissingAlt(quest.encounterConfig)) {
            push(
              `${questPath}.encounter`,
              "BATTLE_ENEMY_IMAGE_ALT",
              `Quest "${quest.title}"'s enemy image needs alternative text.`,
            );
          } else {
            push(
              `${questPath}.encounter`,
              "INVALID_ENCOUNTER",
              `Quest "${quest.title}" has an invalid encounter configuration.`,
            );
          }
        } else {
          const total = quest.activities.length;
          const asked = encounter.data.questionCount ?? total;
          if (encounter.data.questionCount !== null && encounter.data.questionCount > total) {
            push(
              `${questPath}.encounter`,
              "ENCOUNTER_TOO_FEW_QUESTIONS",
              `Quest "${quest.title}" is set to ask ${encounter.data.questionCount} questions but only has ${total}.`,
            );
          }
          if (
            encounter.data.requiredCorrect !== null &&
            encounter.data.requiredCorrect > Math.min(asked, total)
          ) {
            push(
              `${questPath}.encounter`,
              "ENCOUNTER_UNREACHABLE",
              `Quest "${quest.title}" requires ${encounter.data.requiredCorrect} correct answers but only asks ${Math.min(asked, total)}.`,
            );
          }
        }
      }
      if (quest.videoConfig !== null && quest.videoConfig !== undefined) {
        const video = videoConfigSchema.safeParse(quest.videoConfig);
        if (!video.success) {
          push(
            `${questPath}.video`,
            "INVALID_VIDEO",
            `Quest "${quest.title}" has an invalid video lesson configuration.`,
          );
        } else {
          const activityIds = new Set(quest.activities.map((a) => a.id));
          for (const checkpoint of video.data.checkpoints) {
            if (!activityIds.has(checkpoint.activityId)) {
              push(
                `${questPath}.video`,
                "VIDEO_CHECKPOINT_ORPHANED",
                `Quest "${quest.title}" has a video checkpoint pointing at a question that is no longer in the quest — reopen the quest settings and fix it.`,
              );
              break;
            }
          }
        }
      }
      quest.activities.forEach((activity, activityIndex) => {
        const activityPath = `${questPath}.activities[${activityIndex}]`;
        if (activity.type !== "QUESTION") {
          return;
        }
        questionActivityCount += 1;
        const question = activity.question;
        if (!question || question.deletedAt) {
          push(
            activityPath,
            "MISSING_QUESTION",
            "An activity references a deleted or missing question.",
          );
          return;
        }
        if (question.stem.trim().length === 0) {
          push(
            `${activityPath}.question`,
            "EMPTY_STEM",
            "A question has no text.",
          );
        }
        if (question.points < 1) {
          push(
            `${activityPath}.question`,
            "INVALID_POINTS",
            `"${question.stem.slice(0, 40)}" must be worth at least 1 point.`,
          );
        }
        if (question.difficulty < 1 || question.difficulty > 5) {
          push(
            `${activityPath}.question`,
            "INVALID_DIFFICULTY",
            `"${question.stem.slice(0, 40)}" has an out-of-range difficulty.`,
          );
        }
        const content = questionContentSchema.safeParse(question.content);
        if (!content.success) {
          push(
            `${activityPath}.question.content`,
            "INVALID_CONTENT",
            `"${question.stem.slice(0, 40) || "A question"}": ${content.error.issues
              .map((issue) => issue.message)
              .join("; ")}`,
          );
        } else if (
          (content.data.kind === "HOTSPOT" ||
            content.data.kind === "LABELING") &&
          (question.image === null || question.image === undefined)
        ) {
          push(
            `${activityPath}.question.image`,
            "MEDIA_QUESTION_NEEDS_IMAGE",
            `"${question.stem.slice(0, 40)}": ${content.data.kind.toLowerCase()} questions need an attached image.`,
          );
        }
        if (question.image !== null && question.image !== undefined) {
          const image = questionImageSchema.safeParse(question.image);
          if (!image.success) {
            push(
              `${activityPath}.question.image`,
              "INVALID_IMAGE",
              `"${question.stem.slice(0, 40)}": attached image needs alternative text.`,
            );
          }
        }
        if (question.audio !== null && question.audio !== undefined) {
          const audio = questionAudioSchema.safeParse(question.audio);
          if (!audio.success) {
            push(
              `${activityPath}.question.audio`,
              "INVALID_AUDIO",
              `"${question.stem.slice(0, 40)}": attached audio needs a transcript.`,
            );
          }
        }
      });
    });
  });

  if (game.mapConfig !== null && game.mapConfig !== undefined) {
    const map = mapConfigSchema.safeParse(game.mapConfig);
    if (!map.success) {
      push("game.map", "INVALID_MAP", "The quest map configuration is invalid.");
    } else {
      const questIds = new Set(
        game.chapters.flatMap((c) => c.quests.map((q) => q.id)),
      );
      for (const node of map.data.nodes) {
        if (!questIds.has(node.questId)) {
          push(
            "game.map",
            "MAP_NODE_ORPHANED",
            "The quest map points at a quest that no longer exists — reopen the map editor and save it again.",
          );
          break;
        }
      }
    }
  }

  if (questionActivityCount === 0) {
    push(
      "chapters",
      "NO_QUESTIONS",
      "The game needs at least one question before it can be published.",
    );
  }

  return issues;
}
