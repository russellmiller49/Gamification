"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { toActionError, type ActionResult } from "@/lib/action-result";
import { unprocessable } from "@/lib/errors";
import { requireCreator } from "@/modules/auth/guards";
import { parseAllowedOrigins } from "@/modules/games/embed";
import {
  regenerateGameAccessCode,
  updateGameAccess,
} from "@/modules/games/service";

const updateAccessSchema = z.object({
  gameId: z.cuid(),
  accessMode: z.enum(["PUBLIC", "PASSWORD", "ACCESS_CODE"]),
  // Empty string = "leave the stored password unchanged".
  newPassword: z.string().max(200),
  availableFrom: z.coerce.date().nullable(),
  availableUntil: z.coerce.date().nullable(),
  /** Raw textarea content; parsed and validated server-side. */
  embedOriginsText: z.string().max(5_000),
});

export async function updateAccessAction(
  input: unknown,
): Promise<ActionResult<{ accessCode: string | null }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = updateAccessSchema.parse(input);
    if (parsed.newPassword && parsed.newPassword.length < 4) {
      throw unprocessable("Password must be at least 4 characters");
    }
    const origins = parseAllowedOrigins(parsed.embedOriginsText);
    if (!origins.ok) {
      throw unprocessable(origins.error);
    }
    const result = await updateGameAccess(creatorId, parsed.gameId, {
      accessMode: parsed.accessMode,
      newPassword: parsed.newPassword || undefined,
      availableFrom: parsed.availableFrom,
      availableUntil: parsed.availableUntil,
      embedAllowedOrigins: origins.origins,
    });
    revalidatePath(`/games/${parsed.gameId}`);
    return { ok: true, data: { accessCode: result.accessCode } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function regenerateAccessCodeAction(
  input: unknown,
): Promise<ActionResult<{ accessCode: string }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z.object({ gameId: z.cuid() }).parse(input);
    const result = await regenerateGameAccessCode(creatorId, parsed.gameId);
    revalidatePath(`/games/${parsed.gameId}`);
    return { ok: true, data: { accessCode: result.accessCode } };
  } catch (error) {
    return toActionError(error);
  }
}
