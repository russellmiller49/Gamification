import { NextResponse, type NextRequest } from "next/server";

import { startSessionSchema } from "@/modules/runtime/api-schemas";
import { toErrorResponse } from "@/modules/runtime/http";
import { getOrCreateAnonymousLearner } from "@/modules/runtime/learner";
import { startSession } from "@/modules/runtime/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  try {
    const { slug } = await context.params;
    const body: unknown = await request.json().catch(() => ({}));
    const input = startSessionSchema.parse(body);

    const learner = await getOrCreateAnonymousLearner(input.displayName);
    const payload = await startSession({
      slug,
      displayName: input.displayName,
      learnerId: learner.id,
    });
    return NextResponse.json(payload, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
