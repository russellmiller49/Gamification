"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { toActionError, type ActionResult } from "@/lib/action-result";
import { requireCreator } from "@/modules/auth/guards";
import { encounterConfigSchema } from "@/modules/games/encounter";
import { videoConfigSchema } from "@/modules/games/video";
import {
  createChapter,
  createQuest,
  deleteChapter,
  deleteQuest,
  moveActivity,
  reorderActivities,
  reorderChapters,
  reorderQuests,
  updateChapter,
  updateQuest,
} from "@/modules/games/outline-service";
import { getOwnedAsset } from "@/modules/media/service";

const titleSchema = z.string().trim().min(1, "Title is required").max(120);

function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export async function createChapterAction(
  input: unknown,
): Promise<ActionResult<{ chapterId: string }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({ gameId: z.cuid(), title: titleSchema })
      .parse(input);
    const chapter = await createChapter(creatorId, parsed.gameId, parsed.title);
    revalidatePath(`/games/${parsed.gameId}`);
    return ok({ chapterId: chapter.id });
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateChapterAction(
  input: unknown,
): Promise<ActionResult<{ updated: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({
        gameId: z.cuid(),
        chapterId: z.cuid(),
        title: titleSchema,
        description: z.string().trim().max(1000).default(""),
      })
      .parse(input);
    await updateChapter(creatorId, parsed.chapterId, {
      title: parsed.title,
      description: parsed.description,
    });
    revalidatePath(`/games/${parsed.gameId}`);
    return ok({ updated: true });
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteChapterAction(
  input: unknown,
): Promise<ActionResult<{ deleted: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({ gameId: z.cuid(), chapterId: z.cuid() })
      .parse(input);
    await deleteChapter(creatorId, parsed.chapterId);
    revalidatePath(`/games/${parsed.gameId}`);
    return ok({ deleted: true });
  } catch (error) {
    return toActionError(error);
  }
}

export async function reorderChaptersAction(
  input: unknown,
): Promise<ActionResult<{ reordered: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({ gameId: z.cuid(), orderedIds: z.array(z.cuid()).min(1) })
      .parse(input);
    await reorderChapters(creatorId, parsed.gameId, parsed.orderedIds);
    revalidatePath(`/games/${parsed.gameId}`);
    return ok({ reordered: true });
  } catch (error) {
    return toActionError(error);
  }
}

export async function createQuestAction(
  input: unknown,
): Promise<ActionResult<{ questId: string }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({ gameId: z.cuid(), chapterId: z.cuid(), title: titleSchema })
      .parse(input);
    const quest = await createQuest(creatorId, parsed.chapterId, parsed.title);
    revalidatePath(`/games/${parsed.gameId}`);
    return ok({ questId: quest.id });
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateQuestAction(
  input: unknown,
): Promise<ActionResult<{ updated: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({
        gameId: z.cuid(),
        questId: z.cuid(),
        title: titleSchema,
        description: z.string().trim().max(1000).default(""),
        xpReward: z.number().int().min(0).max(10000),
        encounterConfig: encounterConfigSchema,
        videoConfig: videoConfigSchema.nullable().optional(),
      })
      .parse(input);
    if (parsed.encounterConfig.enemy?.image) {
      // Custom enemy art must be an asset this creator owns.
      await getOwnedAsset(creatorId, parsed.encounterConfig.enemy.image.assetId);
    }
    if (parsed.videoConfig) {
      // Video + captions must be assets this creator owns.
      await getOwnedAsset(creatorId, parsed.videoConfig.assetId);
      if (parsed.videoConfig.captionsAssetId) {
        await getOwnedAsset(creatorId, parsed.videoConfig.captionsAssetId);
      }
    }
    await updateQuest(creatorId, parsed.questId, {
      title: parsed.title,
      description: parsed.description,
      xpReward: parsed.xpReward,
      encounterConfig: parsed.encounterConfig,
      videoConfig: parsed.videoConfig ?? null,
    });
    revalidatePath(`/games/${parsed.gameId}`);
    return ok({ updated: true });
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteQuestAction(
  input: unknown,
): Promise<ActionResult<{ deleted: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({ gameId: z.cuid(), questId: z.cuid() })
      .parse(input);
    await deleteQuest(creatorId, parsed.questId);
    revalidatePath(`/games/${parsed.gameId}`);
    return ok({ deleted: true });
  } catch (error) {
    return toActionError(error);
  }
}

export async function reorderQuestsAction(
  input: unknown,
): Promise<ActionResult<{ reordered: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({
        gameId: z.cuid(),
        chapterId: z.cuid(),
        orderedIds: z.array(z.cuid()).min(1),
      })
      .parse(input);
    await reorderQuests(creatorId, parsed.chapterId, parsed.orderedIds);
    revalidatePath(`/games/${parsed.gameId}`);
    return ok({ reordered: true });
  } catch (error) {
    return toActionError(error);
  }
}

export async function reorderActivitiesAction(
  input: unknown,
): Promise<ActionResult<{ reordered: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({
        gameId: z.cuid(),
        questId: z.cuid(),
        orderedActivityIds: z.array(z.cuid()).min(1),
      })
      .parse(input);
    await reorderActivities(
      creatorId,
      parsed.questId,
      parsed.orderedActivityIds,
    );
    revalidatePath(`/games/${parsed.gameId}`);
    return ok({ reordered: true });
  } catch (error) {
    return toActionError(error);
  }
}

export async function moveActivityAction(
  input: unknown,
): Promise<ActionResult<{ moved: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({
        gameId: z.cuid(),
        activityId: z.cuid(),
        targetQuestId: z.cuid(),
      })
      .parse(input);
    await moveActivity(creatorId, parsed.activityId, parsed.targetQuestId);
    revalidatePath(`/games/${parsed.gameId}`);
    return ok({ moved: true });
  } catch (error) {
    return toActionError(error);
  }
}
