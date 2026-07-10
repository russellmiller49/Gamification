import { z } from "zod";

/**
 * Type-specific question payloads stored in Question.content (JSONB) and
 * frozen into QuestionVersion.snapshot. Every question type added in later
 * phases contributes one member to the discriminated union.
 */

export const mcqOptionSchema = z.object({
  // Server-generated, stable across edits — responses and analytics key on it.
  id: z.string().min(1),
  text: z.string().trim().min(1).max(500),
});

export const mcqSingleContentSchema = z
  .object({
    kind: z.literal("MCQ_SINGLE"),
    options: z.array(mcqOptionSchema).min(2).max(8),
    correctOptionId: z.string().min(1),
    shuffleOptions: z.boolean().default(true),
  })
  .refine((c) => c.options.some((o) => o.id === c.correctOptionId), {
    message: "correctOptionId must reference one of the options",
    path: ["correctOptionId"],
  })
  .refine((c) => new Set(c.options.map((o) => o.id)).size === c.options.length, {
    message: "option ids must be unique",
    path: ["options"],
  });

export type McqSingleContent = z.infer<typeof mcqSingleContentSchema>;

export const questionContentSchema = z.discriminatedUnion("kind", [
  mcqSingleContentSchema,
]);

export type QuestionContent = z.infer<typeof questionContentSchema>;

/**
 * The versionable payload of a question: everything that affects meaning,
 * grading, or scoring. Frozen into QuestionVersion.snapshot at publish time.
 */
export const questionSnapshotSchema = z.object({
  type: z.literal("MCQ_SINGLE"),
  stem: z.string().min(1),
  explanation: z.string().nullable(),
  difficulty: z.number().int().min(1).max(5),
  points: z.number().int().min(1),
  content: questionContentSchema,
});

export type QuestionSnapshot = z.infer<typeof questionSnapshotSchema>;
