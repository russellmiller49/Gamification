import { NextResponse, type NextRequest } from "next/server";

import { usePowerSchema } from "@/modules/runtime/api-schemas";
import { toErrorResponse } from "@/modules/runtime/http";
import { getLearnerKeyFromCookie } from "@/modules/runtime/learner";
import { spendPower } from "@/modules/runtime/service";

/** Spend a battle power token (assist-only — never affects scoring). */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ sessionId: string }> },
): Promise<NextResponse> {
  try {
    const { sessionId } = await context.params;
    const body: unknown = await request.json().catch(() => null);
    const input = usePowerSchema.parse(body);
    const learnerKey = await getLearnerKeyFromCookie();
    const result = await spendPower(sessionId, learnerKey, input);
    return NextResponse.json(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
