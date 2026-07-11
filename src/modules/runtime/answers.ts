import { z } from "zod";

import type { QuestionTypeKey } from "@/modules/questions/content-schemas";

/**
 * Learner answer payloads, one schema per question type. Submissions carry
 * `answer` as opaque JSON; the runtime validates it against the schema for
 * the question type found in the published snapshot.
 */

export const mcqSingleAnswerSchema = z.object({
  selectedOptionId: z.string().min(1),
});

export const mcqMultiAnswerSchema = z.object({
  selectedOptionIds: z.array(z.string().min(1)).min(1).max(10),
});

export const trueFalseAnswerSchema = z.object({
  value: z.boolean(),
});

export const numericAnswerSchema = z.object({
  value: z.number().finite(),
});

export const shortTextAnswerSchema = z.object({
  text: z.string().trim().min(1).max(500),
});

export const orderingAnswerSchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(2).max(10),
});

export const matchingAnswerSchema = z.object({
  // leftId → rightId
  matches: z.record(z.string().min(1), z.string().min(1)),
});

export const hotspotAnswerSchema = z.object({
  // Where the learner clicked, in image percent (0-100).
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
});

export const labelingAnswerSchema = z.object({
  // pinId → labelId
  assignments: z.record(z.string().min(1), z.string().min(1)),
});

export const ANSWER_SCHEMAS: Record<QuestionTypeKey, z.ZodTypeAny> = {
  MCQ_SINGLE: mcqSingleAnswerSchema,
  MCQ_MULTI: mcqMultiAnswerSchema,
  TRUE_FALSE: trueFalseAnswerSchema,
  NUMERIC: numericAnswerSchema,
  SHORT_TEXT: shortTextAnswerSchema,
  ORDERING: orderingAnswerSchema,
  MATCHING: matchingAnswerSchema,
  HOTSPOT: hotspotAnswerSchema,
  LABELING: labelingAnswerSchema,
};

export type McqSingleAnswer = z.infer<typeof mcqSingleAnswerSchema>;
export type McqMultiAnswer = z.infer<typeof mcqMultiAnswerSchema>;
export type TrueFalseAnswer = z.infer<typeof trueFalseAnswerSchema>;
export type NumericAnswer = z.infer<typeof numericAnswerSchema>;
export type ShortTextAnswer = z.infer<typeof shortTextAnswerSchema>;
export type OrderingAnswer = z.infer<typeof orderingAnswerSchema>;
export type MatchingAnswer = z.infer<typeof matchingAnswerSchema>;
export type HotspotAnswer = z.infer<typeof hotspotAnswerSchema>;
export type LabelingAnswer = z.infer<typeof labelingAnswerSchema>;

export type LearnerAnswer =
  | McqSingleAnswer
  | McqMultiAnswer
  | TrueFalseAnswer
  | NumericAnswer
  | ShortTextAnswer
  | OrderingAnswer
  | MatchingAnswer
  | HotspotAnswer
  | LabelingAnswer;
