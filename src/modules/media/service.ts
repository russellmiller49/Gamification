import type { MediaAsset, MediaKind } from "@/generated/prisma/client";
import { forbidden, notFound, unprocessable } from "@/lib/errors";
import { createId } from "@/lib/ids";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/modules/games/service";
import { putObject, signedGetUrl } from "@/modules/media/storage";
import type { PlayerGameView } from "@/modules/runtime/player-view";

/** Per-kind upload rules: accepted mime → file extension, and size cap. */
const MEDIA_RULES: Record<
  MediaKind,
  { mimes: Record<string, string>; maxBytes: number; label: string }
> = {
  IMAGE: {
    mimes: {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp",
      "image/gif": "gif",
      "image/svg+xml": "svg",
    },
    maxBytes: 10 * 1024 * 1024,
    label: "Images are limited to 10 MB (PNG, JPEG, WebP, GIF, or SVG)",
  },
  VIDEO: {
    mimes: { "video/mp4": "mp4", "video/webm": "webm" },
    maxBytes: 100 * 1024 * 1024,
    label: "Videos are limited to 100 MB (MP4 or WebM)",
  },
  AUDIO: {
    mimes: {
      "audio/mpeg": "mp3",
      "audio/mp4": "m4a",
      "audio/ogg": "ogg",
      "audio/wav": "wav",
      "audio/x-wav": "wav",
    },
    maxBytes: 30 * 1024 * 1024,
    label: "Audio is limited to 30 MB (MP3, M4A, OGG, or WAV)",
  },
  CAPTIONS: {
    mimes: { "text/vtt": "vtt" },
    maxBytes: 1 * 1024 * 1024,
    label: "Caption files are limited to 1 MB (WebVTT .vtt)",
  },
};

/** Which kind accepts a given mime type (upload routes infer from this). */
export function mediaKindForMime(mimeType: string): MediaKind | null {
  for (const [kind, rules] of Object.entries(MEDIA_RULES)) {
    if (mimeType in rules.mimes) {
      return kind as MediaKind;
    }
  }
  return null;
}

export interface UploadMediaInput {
  kind: MediaKind;
  fileName: string;
  mimeType: string;
  bytes: Buffer;
  /** Images: alt text. Video/audio: not used (transcripts live on usage). */
  altText?: string | undefined;
}

export async function uploadMedia(
  creatorId: string,
  input: UploadMediaInput,
): Promise<MediaAsset> {
  const rules = MEDIA_RULES[input.kind];
  const extension = rules.mimes[input.mimeType];
  if (!extension) {
    throw unprocessable(
      `Unsupported ${input.kind.toLowerCase()} type "${input.mimeType}". ${rules.label}.`,
    );
  }
  if (input.bytes.byteLength === 0) {
    throw unprocessable("The uploaded file is empty");
  }
  if (input.bytes.byteLength > rules.maxBytes) {
    throw unprocessable(rules.label);
  }

  const storageKey = `${input.kind.toLowerCase()}s/${creatorId}/${createId()}.${extension}`;
  await putObject(storageKey, input.bytes, input.mimeType);

  const asset = await prisma.mediaAsset.create({
    data: {
      creatorId,
      kind: input.kind,
      fileName: input.fileName.slice(0, 200),
      mimeType: input.mimeType,
      sizeBytes: input.bytes.byteLength,
      storageKey,
      altText: input.altText?.slice(0, 300) ?? "",
    },
  });
  await writeAuditLog(prisma, creatorId, "media.upload", "MediaAsset", asset.id, {
    kind: asset.kind,
    fileName: asset.fileName,
    sizeBytes: asset.sizeBytes,
  });
  return asset;
}

export interface UploadImageInput {
  fileName: string;
  mimeType: string;
  bytes: Buffer;
  altText?: string | undefined;
}

/** Back-compat wrapper — image uploads predate the general pipeline. */
export async function uploadImage(
  creatorId: string,
  input: UploadImageInput,
): Promise<MediaAsset> {
  return uploadMedia(creatorId, { ...input, kind: "IMAGE" });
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

export async function listMedia(
  creatorId: string,
  kind: MediaKind,
): Promise<MediaAssetView[]> {
  const assets = await prisma.mediaAsset.findMany({
    where: { creatorId, kind, deletedAt: null },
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

/** Back-compat wrapper for the image library UI. */
export async function listImages(creatorId: string): Promise<MediaAssetView[]> {
  return listMedia(creatorId, "IMAGE");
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
      if (quest.video) {
        assetIds.add(quest.video.videoAssetId);
        if (quest.video.captionsAssetId) {
          assetIds.add(quest.video.captionsAssetId);
        }
      }
      for (const activity of quest.activities) {
        if (activity.question.imageAssetId) {
          assetIds.add(activity.question.imageAssetId);
        }
        if (activity.question.audioAssetId) {
          assetIds.add(activity.question.audioAssetId);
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
      if (quest.video) {
        quest.video.videoUrl = urlByAsset.get(quest.video.videoAssetId) ?? null;
        if (quest.video.captionsAssetId) {
          quest.video.captionsUrl =
            urlByAsset.get(quest.video.captionsAssetId) ?? null;
        }
      }
      for (const activity of quest.activities) {
        const assetId = activity.question.imageAssetId;
        if (assetId) {
          activity.question.imageUrl = urlByAsset.get(assetId) ?? null;
        }
        const audioId = activity.question.audioAssetId;
        if (audioId) {
          activity.question.audioUrl = urlByAsset.get(audioId) ?? null;
        }
      }
    }
  }
  return view;
}
