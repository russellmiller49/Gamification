"use server";

import { z } from "zod";

import { toActionError, type ActionResult } from "@/lib/action-result";
import { requireCreator } from "@/modules/auth/guards";
import {
  listImages,
  softDeleteAsset,
  type MediaAssetView,
} from "@/modules/media/service";

export async function listImagesAction(): Promise<
  ActionResult<{ assets: MediaAssetView[] }>
> {
  try {
    const { creatorId } = await requireCreator();
    const assets = await listImages(creatorId);
    return { ok: true, data: { assets } };
  } catch (error) {
    return toActionError(error);
  }
}

const deleteAssetSchema = z.object({ assetId: z.cuid() });

export async function deleteAssetAction(
  input: unknown,
): Promise<ActionResult<{ deleted: true }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = deleteAssetSchema.parse(input);
    await softDeleteAsset(creatorId, parsed.assetId);
    return { ok: true, data: { deleted: true } };
  } catch (error) {
    return toActionError(error);
  }
}
