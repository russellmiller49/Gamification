"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { toActionError, type ActionResult } from "@/lib/action-result";
import { requireCreator } from "@/modules/auth/guards";
import {
  mapConfigSchema,
  mechanicsSchema,
  themeConfigSchema,
} from "@/modules/games/customization";
import { updateGameCustomization } from "@/modules/games/service";
import { THEME_KEYS } from "@/modules/games/themes";
import { getOwnedAsset } from "@/modules/media/service";

export async function updateAppearanceAction(
  input: unknown,
): Promise<ActionResult<{ updated: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({
        gameId: z.cuid(),
        themeKey: z.enum(THEME_KEYS),
        themeConfig: themeConfigSchema,
      })
      .parse(input);
    await updateGameCustomization(creatorId, parsed.gameId, {
      themeKey: parsed.themeKey,
      themeConfig: parsed.themeConfig as unknown as Prisma.InputJsonValue,
    });
    revalidatePath(`/games/${parsed.gameId}`);
    return { ok: true, data: { updated: true } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateMechanicsAction(
  input: unknown,
): Promise<ActionResult<{ updated: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({ gameId: z.cuid(), mechanics: mechanicsSchema })
      .parse(input);
    await updateGameCustomization(creatorId, parsed.gameId, {
      mechanics: parsed.mechanics as unknown as Prisma.InputJsonValue,
    });
    revalidatePath(`/games/${parsed.gameId}`);
    return { ok: true, data: { updated: true } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateMapAction(
  input: unknown,
): Promise<ActionResult<{ updated: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = z
      .object({
        gameId: z.cuid(),
        mapConfig: mapConfigSchema.nullable(),
      })
      .parse(input);
    if (parsed.mapConfig) {
      // The map image must be an asset this creator owns.
      await getOwnedAsset(creatorId, parsed.mapConfig.assetId);
    }
    await updateGameCustomization(creatorId, parsed.gameId, {
      mapConfig: parsed.mapConfig as unknown as Prisma.InputJsonValue | null,
    });
    revalidatePath(`/games/${parsed.gameId}`);
    return { ok: true, data: { updated: true } };
  } catch (error) {
    return toActionError(error);
  }
}
