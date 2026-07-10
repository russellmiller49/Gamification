"use server";

import { revalidatePath } from "next/cache";
import { z, ZodError } from "zod";

import { isAppError } from "@/lib/errors";
import { requireCreator } from "@/modules/auth/guards";
import {
  publishGame,
  rollbackGame,
  unpublishGame,
} from "@/modules/publishing/service";
import type { PublishIssue } from "@/modules/publishing/validation";

const gameIdSchema = z.object({ gameId: z.cuid() });
const rollbackSchema = z.object({
  gameId: z.cuid(),
  versionNumber: z.number().int().min(1),
});

export type PublishActionResult =
  | { ok: true; versionNumber: number; playUrl: string }
  | { ok: false; error: string; issues?: PublishIssue[] };

function toError(error: unknown): { ok: false; error: string } {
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

export async function publishGameAction(
  input: unknown,
): Promise<PublishActionResult> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = gameIdSchema.parse(input);
    const result = await publishGame(creatorId, parsed.gameId);
    if (!result.ok) {
      return {
        ok: false,
        error: "Fix these issues before publishing:",
        issues: result.issues,
      };
    }
    revalidatePath(`/games/${parsed.gameId}`);
    revalidatePath("/dashboard");
    return result;
  } catch (error) {
    return toError(error);
  }
}

export async function rollbackGameAction(
  input: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = rollbackSchema.parse(input);
    await rollbackGame(creatorId, parsed.gameId, parsed.versionNumber);
    revalidatePath(`/games/${parsed.gameId}`);
    return { ok: true };
  } catch (error) {
    return toError(error);
  }
}

export async function unpublishGameAction(
  input: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = gameIdSchema.parse(input);
    await unpublishGame(creatorId, parsed.gameId);
    revalidatePath(`/games/${parsed.gameId}`);
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (error) {
    return toError(error);
  }
}
