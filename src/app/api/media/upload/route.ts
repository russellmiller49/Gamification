import { NextResponse, type NextRequest } from "next/server";

import { requireCreator } from "@/modules/auth/guards";
import { uploadImage } from "@/modules/media/service";
import { signedGetUrl } from "@/modules/media/storage";
import { toErrorResponse } from "@/modules/runtime/http";

/**
 * Creator-only multipart image upload. A route handler (not a server action)
 * because the payload is binary FormData.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const { creatorId } = await requireCreator();

    const formData = await request.formData();
    const file = formData.get("file");
    const altText = formData.get("altText");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: { code: "VALIDATION_FAILED", message: "No file provided" } },
        { status: 400 },
      );
    }

    const asset = await uploadImage(creatorId, {
      fileName: file.name,
      mimeType: file.type,
      bytes: Buffer.from(await file.arrayBuffer()),
      altText: typeof altText === "string" ? altText : undefined,
    });

    return NextResponse.json(
      {
        assetId: asset.id,
        fileName: asset.fileName,
        altText: asset.altText,
        url: await signedGetUrl(asset.storageKey),
      },
      { status: 201 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
