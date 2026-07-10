"use server";

import { revalidatePath } from "next/cache";

import { toActionError, type ActionResult } from "@/lib/action-result";
import { requireCreator } from "@/modules/auth/guards";
import {
  archiveQuestionSchema,
  attachQuestionSchema,
  createQuestionSchema,
  detachQuestionSchema,
  duplicateQuestionSchema,
  updateQuestionSchema,
} from "@/modules/questions/schemas";
import {
  archiveQuestion,
  attachQuestionToGame,
  createQuestion,
  detachQuestionFromGame,
  duplicateQuestion,
  restoreQuestion,
  updateQuestion,
} from "@/modules/questions/service";

function revalidateQuestionSurfaces(gameId?: string | undefined): void {
  if (gameId) {
    revalidatePath(`/games/${gameId}`);
  }
  revalidatePath("/banks");
}

export async function createQuestionAction(
  input: unknown,
): Promise<ActionResult<{ questionId: string }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = createQuestionSchema.parse(input);
    const question = await createQuestion(creatorId, parsed);
    revalidateQuestionSurfaces(parsed.gameId);
    return { ok: true, data: { questionId: question.id } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateQuestionAction(
  input: unknown,
): Promise<ActionResult<{ questionId: string }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = updateQuestionSchema.parse(input);
    const question = await updateQuestion(creatorId, parsed);
    revalidateQuestionSurfaces();
    return { ok: true, data: { questionId: question.id } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function attachQuestionAction(
  input: unknown,
): Promise<ActionResult<{ attached: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = attachQuestionSchema.parse(input);
    await attachQuestionToGame(
      creatorId,
      parsed.gameId,
      parsed.questionId,
      parsed.questId,
    );
    revalidateQuestionSurfaces(parsed.gameId);
    return { ok: true, data: { attached: true } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function detachQuestionAction(
  input: unknown,
): Promise<ActionResult<{ detached: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = detachQuestionSchema.parse(input);
    await detachQuestionFromGame(creatorId, parsed.gameId, parsed.questionId);
    revalidateQuestionSurfaces(parsed.gameId);
    return { ok: true, data: { detached: true } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function archiveQuestionAction(
  input: unknown,
): Promise<ActionResult<{ archived: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = archiveQuestionSchema.parse(input);
    await archiveQuestion(creatorId, parsed.questionId);
    revalidateQuestionSurfaces();
    return { ok: true, data: { archived: true } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function restoreQuestionAction(
  input: unknown,
): Promise<ActionResult<{ restored: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = archiveQuestionSchema.parse(input);
    await restoreQuestion(creatorId, parsed.questionId);
    revalidateQuestionSurfaces();
    return { ok: true, data: { restored: true } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function duplicateQuestionAction(
  input: unknown,
): Promise<ActionResult<{ questionId: string }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = duplicateQuestionSchema.parse(input);
    const copy = await duplicateQuestion(creatorId, parsed.questionId);
    revalidateQuestionSurfaces();
    return { ok: true, data: { questionId: copy.id } };
  } catch (error) {
    return toActionError(error);
  }
}
