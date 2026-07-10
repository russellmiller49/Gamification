import { NextResponse, type NextRequest } from "next/server";

import { submitResponseSchema } from "@/modules/runtime/api-schemas";
import { toErrorResponse } from "@/modules/runtime/http";
import { getLearnerKeyFromCookie } from "@/modules/runtime/learner";
import { submitResponse } from "@/modules/runtime/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
): Promise<NextResponse> {
  try {
    const { sessionId } = await context.params;
    const body: unknown = await request.json().catch(() => null);
    const input = submitResponseSchema.parse(body);
    const learnerKey = await getLearnerKeyFromCookie();
    const result = await submitResponse(sessionId, learnerKey, input);
    return NextResponse.json(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
