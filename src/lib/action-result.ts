import { ZodError } from "zod";

import { isAppError } from "@/lib/errors";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/**
 * Maps expected failures (authorization, validation, domain conflicts) to a
 * result the form can display. Anything else — including NEXT_REDIRECT —
 * propagates to Next.
 */
export function toActionError(error: unknown): { ok: false; error: string } {
  if (isAppError(error)) {
    return { ok: false, error: error.message };
  }
  if (error instanceof ZodError) {
    return {
      ok: false,
      error: error.issues.map((issue) => issue.message).join("; "),
    };
  }
  throw error;
}
