"use server";

import { z } from "zod";

import { toActionError, type ActionResult } from "@/lib/action-result";
import { requireCreator } from "@/modules/auth/guards";
import {
  listMedia,
  softDeleteAsset,
  type MediaAssetView,
} from "@/modules/media/service";

const listMediaSchema = z.object({
  kind: z.enum(["IMAGE", "VIDEO", "AUDIO", "CAPTIONS"]),
});

export async function listMediaAction(
  input: unknown,
): Promise<ActionResult<{ assets: MediaAssetView[] }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = listMediaSchema.parse(input);
    const assets = await listMedia(creatorId, parsed.kind);
    return { ok: true, data: { assets } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Back-compat for the image picker. */
export async function listImagesAction(): Promise<
  ActionResult<{ assets: MediaAssetView[] }>
> {
  return listMediaAction({ kind: "IMAGE" });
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
