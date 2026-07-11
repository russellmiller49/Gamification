import { z } from "zod";

/**
 * Authoring-side input schemas (form-shaped). They differ from the stored
 * content schemas in two ways: element ids are optional (the server assigns
 * missing ones and preserves provided ones so analytics stay stable across
 * edits), and correct answers are expressed by index where that is more
 * natural for a form (single/multi choice).
 */

const authorOptionSchema = z.object({
  id: z.string().optional(),
  text: z.string().trim().min(1, "Text is required").max(500),
});

const authorItemSchema = z.object({
  id: z.string().optional(),
  text: z.string().trim().min(1, "Text is required").max(300),
});

export const mcqSingleAuthorSchema = z
  .object({
    kind: z.literal("MCQ_SINGLE"),
    options: z
      .array(authorOptionSchema)
      .min(2, "At least two options")
      .max(8, "At most eight options"),
    correctIndex: z.number().int().min(0, "Choose the correct answer"),
    shuffleOptions: z.boolean().default(true),
  })
  .refine((d) => d.correctIndex < d.options.length, {
    message: "Choose which option is correct",
    path: ["correctIndex"],
  });

export const mcqMultiAuthorSchema = z
  .object({
    kind: z.literal("MCQ_MULTI"),
    options: z
      .array(authorOptionSchema)
      .min(2, "At least two options")
      .max(10, "At most ten options"),
    correctIndexes: z
      .array(z.number().int().min(0))
      .min(1, "Mark at least one option as correct"),
    shuffleOptions: z.boolean().default(true),
    partialCredit: z.boolean().default(false),
  })
  .refine((d) => d.correctIndexes.every((index) => index < d.options.length), {
    message: "A correct answer points at a removed option",
    path: ["correctIndexes"],
  })
  .refine((d) => new Set(d.correctIndexes).size === d.correctIndexes.length, {
    message: "Duplicate correct answers",
    path: ["correctIndexes"],
  });

export const trueFalseAuthorSchema = z.object({
  kind: z.literal("TRUE_FALSE"),
  correctValue: z.boolean(),
  trueLabel: z.string().trim().min(1).max(80).default("True"),
  falseLabel: z.string().trim().min(1).max(80).default("False"),
});

export const numericAuthorSchema = z.object({
  kind: z.literal("NUMERIC"),
  correctValue: z.number({ message: "Enter the correct value" }).finite(),
  tolerance: z.number().min(0, "Tolerance cannot be negative").default(0),
  toleranceType: z.enum(["absolute", "percent"]).default("absolute"),
  unitLabel: z.string().trim().max(30).default(""),
});

export const shortTextAuthorSchema = z.object({
  kind: z.literal("SHORT_TEXT"),
  acceptedAnswers: z
    .array(z.string().trim().min(1, "Answer text is required").max(200))
    .min(1, "Add at least one accepted answer")
    .max(20),
  caseSensitive: z.boolean().default(false),
});

export const orderingAuthorSchema = z.object({
  kind: z.literal("ORDERING"),
  // Authored in the CORRECT order; the player always sees them shuffled.
  items: z
    .array(authorItemSchema)
    .min(2, "At least two items")
    .max(10, "At most ten items"),
});

export const matchingAuthorSchema = z.object({
  kind: z.literal("MATCHING"),
  pairs: z
    .array(
      z.object({
        leftId: z.string().optional(),
        rightId: z.string().optional(),
        left: z.string().trim().min(1, "Text is required").max(300),
        right: z.string().trim().min(1, "Text is required").max(300),
      }),
    )
    .min(2, "At least two pairs")
    .max(10, "At most ten pairs"),
  partialCredit: z.boolean().default(true),
});

// HOTSPOT: regions authored as percent rectangles on the question image;
// at least one marked correct.
export const hotspotAuthorSchema = z.object({
  kind: z.literal("HOTSPOT"),
  regions: z
    .array(
      z.object({
        id: z.string().optional(),
        label: z.string().trim().min(1, "Label is required").max(120),
        x: z.number().min(0).max(100),
        y: z.number().min(0).max(100),
        width: z.number().min(0.5).max(100),
        height: z.number().min(0.5).max(100),
        correct: z.boolean().default(false),
      }),
    )
    .min(1, "Add at least one region")
    .max(20, "At most twenty regions"),
});

// LABELING: pins placed on the question image, each with the correct label.
export const labelingAuthorSchema = z.object({
  kind: z.literal("LABELING"),
  pins: z
    .array(
      z.object({
        pinId: z.string().optional(),
        labelId: z.string().optional(),
        label: z.string().trim().min(1, "Label is required").max(120),
        x: z.number().min(0).max(100),
        y: z.number().min(0).max(100),
      }),
    )
    .min(2, "Add at least two pins")
    .max(15, "At most fifteen pins"),
  partialCredit: z.boolean().default(true),
});

export const authorContentSchema = z.discriminatedUnion("kind", [
  mcqSingleAuthorSchema,
  mcqMultiAuthorSchema,
  trueFalseAuthorSchema,
  numericAuthorSchema,
  shortTextAuthorSchema,
  orderingAuthorSchema,
  matchingAuthorSchema,
  hotspotAuthorSchema,
  labelingAuthorSchema,
]);

export type AuthorContent = z.infer<typeof authorContentSchema>;

export const questionImageInputSchema = z
  .object({
    assetId: z.string().min(1),
    altText: z
      .string()
      .trim()
      .min(1, "Images need alternative text")
      .max(300),
  })
  .nullable()
  .default(null);

export const questionAudioInputSchema = z
  .object({
    assetId: z.string().min(1),
    transcript: z
      .string()
      .trim()
      .min(1, "Audio needs a transcript")
      .max(5000),
  })
  .nullable()
  .default(null);

export const questionCoreSchema = z.object({
  stem: z.string().trim().min(1, "Question text is required").max(2000),
  explanation: z.string().trim().max(2000).default(""),
  hint: z.string().trim().max(500).default(""),
  difficulty: z.number().int().min(1).max(5).default(2),
  points: z.number().int().min(1).max(1000).default(10),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  image: questionImageInputSchema,
  audio: questionAudioInputSchema,
  typePayload: authorContentSchema,
});

export const createQuestionSchema = questionCoreSchema
  .extend({
    // Exactly one target: a game (question lands in the default bank AND is
    // attached to the game) or a bank (authoring from the bank library).
    gameId: z.cuid().optional(),
    bankId: z.cuid().optional(),
    // With gameId: which quest to attach to (defaults to the first quest).
    questId: z.cuid().optional(),
  })
  .refine((d) => Boolean(d.gameId) !== Boolean(d.bankId), {
    message: "Provide either gameId or bankId",
    path: ["gameId"],
  });

export const updateQuestionSchema = questionCoreSchema.extend({
  questionId: z.cuid(),
});

export type CreateQuestionInput = z.infer<typeof createQuestionSchema>;
export type UpdateQuestionInput = z.infer<typeof updateQuestionSchema>;

export const attachQuestionSchema = z.object({
  gameId: z.cuid(),
  questionId: z.cuid(),
  questId: z.cuid().optional(),
});

export const detachQuestionSchema = z.object({
  gameId: z.cuid(),
  questionId: z.cuid(),
});

export const archiveQuestionSchema = z.object({
  questionId: z.cuid(),
});

export const duplicateQuestionSchema = z.object({
  questionId: z.cuid(),
});
