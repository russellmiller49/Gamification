import { z } from "zod";

/**
 * Type-specific question payloads stored in Question.content (JSONB) and
 * frozen into QuestionVersion.snapshot. Every question type contributes one
 * member to the discriminated union.
 *
 * Design rules that keep answers un-leakable and analytics stable:
 * - Every selectable/arrangeable element carries a server-generated id that
 *   is stable across edits.
 * - MATCHING pairs carry SEPARATE left/right ids — if both sides shared the
 *   pair id, the association would be readable from the player payload.
 * - ORDERING items are stored in the correct order; the player view ships a
 *   shuffled copy, so array order never leaks.
 */

export const mcqOptionSchema = z.object({
  // Server-generated, stable across edits — responses and analytics key on it.
  id: z.string().min(1),
  text: z.string().trim().min(1).max(500),
});

const uniqueIds = (items: { id: string }[]) =>
  new Set(items.map((item) => item.id)).size === items.length;

// ---------------------------------------------------------------------------
// MCQ_SINGLE
// ---------------------------------------------------------------------------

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
  .refine((c) => uniqueIds(c.options), {
    message: "option ids must be unique",
    path: ["options"],
  });

export type McqSingleContent = z.infer<typeof mcqSingleContentSchema>;

// ---------------------------------------------------------------------------
// MCQ_MULTI
// ---------------------------------------------------------------------------

export const mcqMultiContentSchema = z
  .object({
    kind: z.literal("MCQ_MULTI"),
    options: z.array(mcqOptionSchema).min(2).max(10),
    correctOptionIds: z.array(z.string().min(1)).min(1),
    shuffleOptions: z.boolean().default(true),
    // false → all-or-nothing; true → points × (correct picks − wrong picks)/|correct|, floored at 0.
    partialCredit: z.boolean().default(false),
  })
  .refine((c) => uniqueIds(c.options), {
    message: "option ids must be unique",
    path: ["options"],
  })
  .refine(
    (c) => new Set(c.correctOptionIds).size === c.correctOptionIds.length,
    { message: "correctOptionIds must be unique", path: ["correctOptionIds"] },
  )
  .refine(
    (c) =>
      c.correctOptionIds.every((id) => c.options.some((o) => o.id === id)),
    {
      message: "every correctOptionId must reference an option",
      path: ["correctOptionIds"],
    },
  );

export type McqMultiContent = z.infer<typeof mcqMultiContentSchema>;

// ---------------------------------------------------------------------------
// TRUE_FALSE
// ---------------------------------------------------------------------------

export const trueFalseContentSchema = z.object({
  kind: z.literal("TRUE_FALSE"),
  correctValue: z.boolean(),
  // Creator-customizable labels ("Fact/Myth", "Indicated/Contraindicated"…).
  trueLabel: z.string().trim().min(1).max(80).default("True"),
  falseLabel: z.string().trim().min(1).max(80).default("False"),
});

export type TrueFalseContent = z.infer<typeof trueFalseContentSchema>;

// ---------------------------------------------------------------------------
// NUMERIC
// ---------------------------------------------------------------------------

export const numericContentSchema = z.object({
  kind: z.literal("NUMERIC"),
  correctValue: z.number().finite(),
  tolerance: z.number().min(0).default(0),
  toleranceType: z.enum(["absolute", "percent"]).default("absolute"),
  // Shown next to the input, e.g. "mmHg", "km", "mol/L".
  unitLabel: z.string().trim().max(30).default(""),
});

export type NumericContent = z.infer<typeof numericContentSchema>;

// ---------------------------------------------------------------------------
// SHORT_TEXT
// ---------------------------------------------------------------------------

export const shortTextContentSchema = z.object({
  kind: z.literal("SHORT_TEXT"),
  acceptedAnswers: z
    .array(z.string().trim().min(1).max(200))
    .min(1)
    .max(20),
  caseSensitive: z.boolean().default(false),
});

export type ShortTextContent = z.infer<typeof shortTextContentSchema>;

// ---------------------------------------------------------------------------
// ORDERING — items are stored in the CORRECT order.
// ---------------------------------------------------------------------------

export const orderingItemSchema = z.object({
  id: z.string().min(1),
  text: z.string().trim().min(1).max(300),
});

// No shuffle flag: the player view ALWAYS shuffles (an unshuffled display
// would show the correct order outright).
export const orderingContentSchema = z
  .object({
    kind: z.literal("ORDERING"),
    items: z.array(orderingItemSchema).min(2).max(10),
  })
  .refine((c) => uniqueIds(c.items), {
    message: "item ids must be unique",
    path: ["items"],
  });

export type OrderingContent = z.infer<typeof orderingContentSchema>;

// ---------------------------------------------------------------------------
// MATCHING — separate left/right ids so the pairing never leaks by identity.
// ---------------------------------------------------------------------------

export const matchingPairSchema = z.object({
  leftId: z.string().min(1),
  rightId: z.string().min(1),
  left: z.string().trim().min(1).max(300),
  right: z.string().trim().min(1).max(300),
});

// No shuffle flag: the right column is ALWAYS shuffled (aligned columns
// would show the pairing outright).
export const matchingContentSchema = z
  .object({
    kind: z.literal("MATCHING"),
    pairs: z.array(matchingPairSchema).min(2).max(10),
    // true → points scale with the fraction of correctly matched pairs.
    partialCredit: z.boolean().default(true),
  })
  .refine(
    (c) => new Set(c.pairs.map((p) => p.leftId)).size === c.pairs.length,
    { message: "left ids must be unique", path: ["pairs"] },
  )
  .refine(
    (c) => new Set(c.pairs.map((p) => p.rightId)).size === c.pairs.length,
    { message: "right ids must be unique", path: ["pairs"] },
  );

export type MatchingContent = z.infer<typeof matchingContentSchema>;

// ---------------------------------------------------------------------------
// HOTSPOT — click the correct region on the question's image. Regions are
// axis-aligned rectangles in PERCENT of the image (0-100), so they scale
// with any rendered size. A click inside ANY correct region is correct.
// Region ids/geometry are stripped from the player view (they'd reveal the
// answer); the player reports a click point and the server tests membership.
// ---------------------------------------------------------------------------

export const hotspotRegionSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().trim().min(1).max(120),
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    width: z.number().min(0.5).max(100),
    height: z.number().min(0.5).max(100),
    correct: z.boolean().default(false),
  })
  .refine((r) => r.x + r.width <= 100.01 && r.y + r.height <= 100.01, {
    message: "region must stay within the image",
    path: ["width"],
  });

export const hotspotContentSchema = z
  .object({
    kind: z.literal("HOTSPOT"),
    regions: z.array(hotspotRegionSchema).min(1).max(20),
  })
  .refine((c) => c.regions.some((r) => r.correct), {
    message: "at least one region must be marked correct",
    path: ["regions"],
  })
  .refine(
    (c) => new Set(c.regions.map((r) => r.id)).size === c.regions.length,
    { message: "region ids must be unique", path: ["regions"] },
  );

export type HotspotContent = z.infer<typeof hotspotContentSchema>;
export type HotspotRegion = z.infer<typeof hotspotRegionSchema>;

// ---------------------------------------------------------------------------
// LABELING — numbered pins on the question's image, each matched to the
// correct label. Pins carry percent coordinates; the label bank is shown
// shuffled. Answering assigns a labelId to each pinId. Partial credit by
// default. The player view keeps pin positions (needed to render) but the
// correct pin→label mapping is stripped.
// ---------------------------------------------------------------------------

export const labelPinSchema = z.object({
  pinId: z.string().min(1),
  labelId: z.string().min(1),
  /** The correct label's text (also the label-bank entry for this pin). */
  label: z.string().trim().min(1).max(120),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
});

export const labelingContentSchema = z
  .object({
    kind: z.literal("LABELING"),
    pins: z.array(labelPinSchema).min(2).max(15),
    partialCredit: z.boolean().default(true),
  })
  .refine(
    (c) => new Set(c.pins.map((p) => p.pinId)).size === c.pins.length,
    { message: "pin ids must be unique", path: ["pins"] },
  )
  .refine(
    (c) => new Set(c.pins.map((p) => p.labelId)).size === c.pins.length,
    { message: "label ids must be unique", path: ["pins"] },
  );

export type LabelingContent = z.infer<typeof labelingContentSchema>;
export type LabelPin = z.infer<typeof labelPinSchema>;

// ---------------------------------------------------------------------------
// Union + versionable snapshot
// ---------------------------------------------------------------------------

export const questionContentSchema = z.discriminatedUnion("kind", [
  mcqSingleContentSchema,
  mcqMultiContentSchema,
  trueFalseContentSchema,
  numericContentSchema,
  shortTextContentSchema,
  orderingContentSchema,
  matchingContentSchema,
  hotspotContentSchema,
  labelingContentSchema,
]);

export type QuestionContent = z.infer<typeof questionContentSchema>;

export const QUESTION_TYPES = [
  "MCQ_SINGLE",
  "MCQ_MULTI",
  "TRUE_FALSE",
  "NUMERIC",
  "SHORT_TEXT",
  "ORDERING",
  "MATCHING",
  "HOTSPOT",
  "LABELING",
] as const;

export type QuestionTypeKey = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionTypeKey, string> = {
  MCQ_SINGLE: "Multiple choice",
  MCQ_MULTI: "Multiple select",
  TRUE_FALSE: "True / False",
  NUMERIC: "Numeric",
  SHORT_TEXT: "Short text",
  ORDERING: "Ordering",
  MATCHING: "Matching",
  HOTSPOT: "Hotspot (click the image)",
  LABELING: "Labeling (match pins)",
};

/** Optional image attached to a question (asset stored in object storage). */
export const questionImageSchema = z.object({
  assetId: z.string().min(1),
  altText: z.string().trim().min(1, "Images need alternative text").max(300),
});

export type QuestionImage = z.infer<typeof questionImageSchema>;

/**
 * Optional audio attached to a question (listening comprehension etc.).
 * The transcript is the accessibility contract — required before publish.
 */
export const questionAudioSchema = z.object({
  assetId: z.string().min(1),
  transcript: z
    .string()
    .trim()
    .min(1, "Audio needs a transcript")
    .max(5000),
});

export type QuestionAudio = z.infer<typeof questionAudioSchema>;

/**
 * The versionable payload of a question: everything that affects meaning,
 * grading, or scoring. Frozen into QuestionVersion.snapshot at publish time.
 */
export const questionSnapshotSchema = z
  .object({
    type: z.enum(QUESTION_TYPES),
    stem: z.string().min(1),
    explanation: z.string().nullable(),
    hint: z.string().nullable().default(null),
    difficulty: z.number().int().min(1).max(5),
    points: z.number().int().min(1),
    image: questionImageSchema.nullable().default(null),
    audio: questionAudioSchema.nullable().default(null),
    content: questionContentSchema,
  })
  .refine((snapshot) => snapshot.type === snapshot.content.kind, {
    message: "question type must match content kind",
    path: ["type"],
  });

export type QuestionSnapshot = z.infer<typeof questionSnapshotSchema>;
