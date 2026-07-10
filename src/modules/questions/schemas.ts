import { z } from "zod";

const optionInputSchema = z.object({
  // Present when editing: keeps option ids stable so analytics survive edits.
  id: z.string().optional(),
  text: z.string().trim().min(1, "Option text is required").max(500),
});

const mcqQuestionBaseSchema = z.object({
  stem: z.string().trim().min(1, "Question text is required").max(2000),
  explanation: z.string().trim().max(2000).default(""),
  difficulty: z.number().int().min(1).max(5).default(2),
  points: z.number().int().min(1).max(1000).default(10),
  options: z
    .array(optionInputSchema)
    .min(2, "At least two options are required")
    .max(8, "At most eight options are supported"),
  correctIndex: z.number().int().min(0, "Choose the correct answer"),
});

export const createMcqQuestionSchema = mcqQuestionBaseSchema
  .extend({ gameId: z.cuid() })
  .refine((data) => data.correctIndex < data.options.length, {
    message: "Choose which option is correct",
    path: ["correctIndex"],
  });

export const updateMcqQuestionSchema = mcqQuestionBaseSchema
  .extend({ gameId: z.cuid(), questionId: z.cuid() })
  .refine((data) => data.correctIndex < data.options.length, {
    message: "Choose which option is correct",
    path: ["correctIndex"],
  });

export type CreateMcqQuestionInput = z.infer<typeof createMcqQuestionSchema>;
export type UpdateMcqQuestionInput = z.infer<typeof updateMcqQuestionSchema>;

export const deleteQuestionSchema = z.object({
  gameId: z.cuid(),
  questionId: z.cuid(),
});
