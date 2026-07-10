import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { isAppError } from "@/lib/errors";

/**
 * Uniform error mapping for the learner runtime API. Learner clients key on
 * `error.code` (e.g. VERSION_MISMATCH → restart session).
 */
export function toErrorResponse(error: unknown): NextResponse {
  if (isAppError(error)) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message } },
      { status: error.httpStatus },
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_FAILED",
          message: "Invalid request",
          issues: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      },
      { status: 400 },
    );
  }
  console.error("runtime api error", error);
  return NextResponse.json(
    { error: { code: "INTERNAL", message: "Something went wrong" } },
    { status: 500 },
  );
}
