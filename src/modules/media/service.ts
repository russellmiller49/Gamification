import type { MediaAsset } from "@/generated/prisma/client";
import { forbidden, notFound, unprocessable } from "@/lib/errors";
import { createId } from "@/lib/ids";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/modules/games/service";
import { putObject, signedGetUrl } from "@/modules/media/storage";
import type { PlayerGameView } from "@/modules/runtime/player-view";

const IMAGE_MIME_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
};

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface UploadImageInput {
  fileName: string;
  mimeType: string;
  bytes: Buffer;
  altText?: string | undefined;
}

export async function uploadImage(
  creatorId: string,
  input: UploadImageInput,
): Promise<MediaAsset> {
  const extension = IMAGE_MIME_EXTENSIONS[input.mimeType];
  if (!extension) {
    throw unprocessable(
      `Unsupported image type "${input.mimeType}". Use PNG, JPEG, WebP, GIF, or SVG.`,
    );
  }
  if (input.bytes.byteLength === 0) {
    throw unprocessable("The uploaded file is empty");
  }
  if (input.bytes.byteLength > MAX_IMAGE_BYTES) {
    throw unprocessable("Images are limited to 10 MB");
  }

  const storageKey = `images/${creatorId}/${createId()}.${extension}`;
  await putObject(storageKey, input.bytes, input.mimeType);

  const asset = await prisma.mediaAsset.create({
    data: {
      creatorId,
      kind: "IMAGE",
      fileName: input.fileName.slice(0, 200),
      mimeType: input.mimeType,
      sizeBytes: input.bytes.byteLength,
      storageKey,
      altText: input.altText?.slice(0, 300) ?? "",
    },
  });
  await writeAuditLog(prisma, creatorId, "media.upload", "MediaAsset", asset.id, {
    fileName: asset.fileName,
    sizeBytes: asset.sizeBytes,
  });
  return asset;
}

export async function getOwnedAsset(
  creatorId: string,
  assetId: string,
): Promise<MediaAsset> {
  const asset = await prisma.mediaAsset.findUnique({ where: { id: assetId } });
  if (!asset || asset.deletedAt) {
    throw notFound("Media asset not found");
  }
  if (asset.creatorId !== creatorId) {
    throw forbidden("You do not have access to this asset");
  }
  return asset;
}

export interface MediaAssetView {
  id: string;
  fileName: string;
  altText: string;
  sizeBytes: number;
  createdAt: Date;
  url: string;
}

export async function listImages(creatorId: string): Promise<MediaAssetView[]> {
  const assets = await prisma.mediaAsset.findMany({
    where: { creatorId, kind: "IMAGE", deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return Promise.all(
    assets.map(async (asset) => ({
      id: asset.id,
      fileName: asset.fileName,
      altText: asset.altText,
      sizeBytes: asset.sizeBytes,
      createdAt: asset.createdAt,
      url: await signedGetUrl(asset.storageKey),
    })),
  );
}

export async function softDeleteAsset(
  creatorId: string,
  assetId: string,
): Promise<void> {
  await getOwnedAsset(creatorId, assetId);
  await prisma.mediaAsset.update({
    where: { id: assetId },
    data: { deletedAt: new Date() },
  });
  await writeAuditLog(prisma, creatorId, "media.delete", "MediaAsset", assetId);
}

/**
 * Fills PlayerQuestion.imageUrl with short-lived signed URLs for every
 * question that carries an image. Missing/deleted assets degrade to no
 * image rather than failing the session.
 */
export async function resolvePlayerImageUrls(
  view: PlayerGameView,
): Promise<PlayerGameView> {
  const assetIds = new Set<string>();
  if (view.game.map?.assetId) {
    assetIds.add(view.game.map.assetId);
  }
  for (const chapter of view.chapters) {
    for (const quest of chapter.quests) {
      if (quest.enemy?.imageAssetId) {
        assetIds.add(quest.enemy.imageAssetId);
      }
      for (const activity of quest.activities) {
        if (activity.question.imageAssetId) {
          assetIds.add(activity.question.imageAssetId);
        }
      }
    }
  }
  if (assetIds.size === 0) {
    return view;
  }

  const assets = await prisma.mediaAsset.findMany({
    where: { id: { in: [...assetIds] }, deletedAt: null },
    select: { id: true, storageKey: true },
  });
  const urlByAsset = new Map<string, string>();
  await Promise.all(
    assets.map(async (asset) => {
      urlByAsset.set(asset.id, await signedGetUrl(asset.storageKey));
    }),
  );

  if (view.game.map?.assetId) {
    view.game.mapImageUrl = urlByAsset.get(view.game.map.assetId) ?? null;
  }
  for (const chapter of view.chapters) {
    for (const quest of chapter.quests) {
      if (quest.enemy?.imageAssetId) {
        quest.enemy.imageUrl = urlByAsset.get(quest.enemy.imageAssetId) ?? null;
      }
      for (const activity of quest.activities) {
        const assetId = activity.question.imageAssetId;
        if (assetId) {
          activity.question.imageUrl = urlByAsset.get(assetId) ?? null;
        }
      }
    }
  }
  return view;
}
