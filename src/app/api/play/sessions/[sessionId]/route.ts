import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/modules/runtime/http";
import { getLearnerKeyFromCookie } from "@/modules/runtime/learner";
import { getSessionState } from "@/modules/runtime/service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
): Promise<NextResponse> {
  try {
    const { sessionId } = await context.params;
    const learnerKey = await getLearnerKeyFromCookie();
    const payload = await getSessionState(sessionId, learnerKey);
    return NextResponse.json(payload);
  } catch (error) {
    return toErrorResponse(error);
  }
}
