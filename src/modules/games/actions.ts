"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";

import { isAppError } from "@/lib/errors";
import { requireCreator } from "@/modules/auth/guards";
import {
  createGameSchema,
  gameIdSchema,
  updateGameSchema,
} from "@/modules/games/schemas";
import {
  createGame,
  softDeleteGame,
  updateGame,
} from "@/modules/games/service";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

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
  // Anything else (including NEXT_REDIRECT) propagates to Next.
  throw error;
}

export async function createGameAction(
  input: unknown,
): Promise<ActionResult<{ gameId: string }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = createGameSchema.parse(input);
    const game = await createGame(creatorId, parsed);
    revalidatePath("/dashboard");
    return { ok: true, data: { gameId: game.id } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateGameAction(
  input: unknown,
): Promise<ActionResult<{ gameId: string }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = updateGameSchema.parse(input);
    const game = await updateGame(creatorId, parsed);
    revalidatePath(`/games/${game.id}`);
    revalidatePath("/dashboard");
    return { ok: true, data: { gameId: game.id } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteGameAction(
  input: unknown,
): Promise<ActionResult<{ deleted: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = gameIdSchema.parse(input);
    await softDeleteGame(creatorId, parsed.gameId);
    revalidatePath("/dashboard");
    return { ok: true, data: { deleted: true } };
  } catch (error) {
    return toActionError(error);
  }
}
