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
  selectedOptionId: z.string().min(1),
  responseTimeMs: z.number().int().positive().optional(),
});

export type StartSessionInput = z.infer<typeof startSessionSchema>;
export type SubmitResponseInput = z.infer<typeof submitResponseSchema>;
