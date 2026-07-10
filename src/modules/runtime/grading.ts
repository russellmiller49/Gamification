import type { CompiledMcqSingle } from "@/modules/publishing/definition";

export type GradeResult =
  | { valid: false }
  | { valid: true; isCorrect: boolean; pointsAwarded: number };

/**
 * Pure grading for a single-answer multiple-choice question. Server-side in
 * live play; also used client-side by the creator's draft preview (where
 * exposing answers to the creator is fine).
 */
export function gradeMcqSingle(
  question: Pick<CompiledMcqSingle, "options" | "correctOptionId" | "points">,
  selectedOptionId: string,
): GradeResult {
  const isKnownOption = question.options.some(
    (option) => option.id === selectedOptionId,
  );
  if (!isKnownOption) {
    return { valid: false };
  }
  const isCorrect = selectedOptionId === question.correctOptionId;
  return {
    valid: true,
    isCorrect,
    pointsAwarded: isCorrect ? question.points : 0,
  };
}
