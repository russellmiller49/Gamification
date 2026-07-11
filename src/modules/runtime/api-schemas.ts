import { z } from "zod";

import { POWER_KINDS } from "@/modules/runtime/battle";

export const startSessionSchema = z.object({
  displayName: z
    .string()
    .trim()
    .max(60, "Display name is too long")
    .optional(),
});

export const submitResponseSchema = z.object({
  idempotencyKey: z.uuid(),
  activityNodeId: z.string().min(1),
  questionVersionId: z.string().min(1),
  // Type-specific payload; validated against the question's answer schema
  // (per snapshot) inside the runtime service.
  answer: z.unknown(),
  responseTimeMs: z.number().int().positive().optional(),
  hintUsed: z.boolean().default(false),
});

export const usePowerSchema = z.object({
  idempotencyKey: z.uuid(),
  kind: z.enum(POWER_KINDS),
  activityNodeId: z.string().min(1),
});

export type StartSessionInput = z.infer<typeof startSessionSchema>;
// Input side: hintUsed may be omitted (defaults to false at parse time and
// in the service), which keeps direct service callers (tests) ergonomic.
export type SubmitResponseInput = z.input<typeof submitResponseSchema>;
export type UsePowerInput = z.infer<typeof usePowerSchema>;
