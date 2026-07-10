"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";

import { isAppError } from "@/lib/errors";
import { requireCreator } from "@/modules/auth/guards";
import type { ActionResult } from "@/modules/games/actions";
import {
  createMcqQuestionSchema,
  deleteQuestionSchema,
  updateMcqQuestionSchema,
} from "@/modules/questions/schemas";
import {
  createMcqQuestion,
  softDeleteQuestion,
  updateMcqQuestion,
} from "@/modules/questions/service";

function toActionError(error: unknown): { ok: false; error: string } {
  if (isAppError(error)) {
    return { ok: false, error: error.message };
  }
  if (error instanceof ZodError) {
    return {
      ok: false,
      error: error.issues.map((issue) => issue.message).join("; "),
    };
  }
  throw error;
}

export async function createMcqQuestionAction(
  input: unknown,
): Promise<ActionResult<{ questionId: string }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = createMcqQuestionSchema.parse(input);
    const question = await createMcqQuestion(creatorId, parsed);
    revalidatePath(`/games/${parsed.gameId}`);
    return { ok: true, data: { questionId: question.id } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateMcqQuestionAction(
  input: unknown,
): Promise<ActionResult<{ questionId: string }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = updateMcqQuestionSchema.parse(input);
    const question = await updateMcqQuestion(creatorId, parsed);
    revalidatePath(`/games/${parsed.gameId}`);
    return { ok: true, data: { questionId: question.id } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteQuestionAction(
  input: unknown,
): Promise<ActionResult<{ deleted: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = deleteQuestionSchema.parse(input);
    await softDeleteQuestion(creatorId, parsed.gameId, parsed.questionId);
    revalidatePath(`/games/${parsed.gameId}`);
    return { ok: true, data: { deleted: true } };
  } catch (error) {
    return toActionError(error);
  }
}
