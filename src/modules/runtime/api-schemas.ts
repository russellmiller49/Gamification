import { z } from "zod";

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
});

export type StartSessionInput = z.infer<typeof startSessionSchema>;
export type SubmitResponseInput = z.infer<typeof submitResponseSchema>;
