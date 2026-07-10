import { NextResponse } from "next/server";

import { requireCreator } from "@/modules/auth/guards";
import { buildExportPackage } from "@/modules/publishing/export/service";
import { toErrorResponse } from "@/modules/runtime/http";

/** Creator-only: download the published game as an offline zip package. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ gameId: string }> },
): Promise<NextResponse | Response> {
  try {
    const { creatorId } = await requireCreator();
    const { gameId } = await context.params;
    const pack = await buildExportPackage(creatorId, gameId);
    return new Response(new Uint8Array(pack.zip), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${pack.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
