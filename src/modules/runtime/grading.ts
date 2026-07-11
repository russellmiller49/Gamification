import { normalizeText } from "@/lib/text";
import type {
  HotspotContent,
  LabelingContent,
  MatchingContent,
  McqMultiContent,
  McqSingleContent,
  NumericContent,
  OrderingContent,
  QuestionContent,
  ShortTextContent,
  TrueFalseContent,
} from "@/modules/questions/content-schemas";
import {
  hotspotAnswerSchema,
  labelingAnswerSchema,
  matchingAnswerSchema,
  mcqMultiAnswerSchema,
  mcqSingleAnswerSchema,
  numericAnswerSchema,
  orderingAnswerSchema,
  shortTextAnswerSchema,
  trueFalseAnswerSchema,
} from "@/modules/runtime/answers";

/**
 * Pure grading for every question type. Server-side in live play; also used
 * client-side by the creator's draft preview (where seeing answers is fine).
 *
 * `correctness` is 0..1; partial-credit types can land in between. A response
 * counts as "correct" for analytics only at full credit.
 */

export type AnswerReveal =
  | { kind: "MCQ_SINGLE"; correctOptionId: string }
  | { kind: "MCQ_MULTI"; correctOptionIds: string[] }
  | { kind: "TRUE_FALSE"; correctValue: boolean }
  | {
      kind: "NUMERIC";
      correctValue: number;
      tolerance: number;
      toleranceType: "absolute" | "percent";
      unitLabel: string;
    }
  | { kind: "SHORT_TEXT"; acceptedAnswers: string[] }
  | { kind: "ORDERING"; correctOrder: { id: string; text: string }[] }
  | {
      kind: "MATCHING";
      correctMatches: { leftId: string; rightId: string }[];
    }
  | {
      kind: "HOTSPOT";
      /** Correct regions, revealed as outlines after answering. */
      correctRegions: {
        label: string;
        x: number;
        y: number;
        width: number;
        height: number;
      }[];
    }
  | {
      kind: "LABELING";
      correctPins: { pinId: string; label: string }[];
    };

export type GradeOutcome =
  | { valid: false; reason: string }
  | {
      valid: true;
      isCorrect: boolean;
      correctness: number;
      pointsAwarded: number;
      reveal: AnswerReveal;
    };

/** The post-grading answer disclosure for a question, derived from content. */
export function revealFor(content: QuestionContent): AnswerReveal {
  switch (content.kind) {
    case "MCQ_SINGLE":
      return { kind: "MCQ_SINGLE", correctOptionId: content.correctOptionId };
    case "MCQ_MULTI":
      return { kind: "MCQ_MULTI", correctOptionIds: content.correctOptionIds };
    case "TRUE_FALSE":
      return { kind: "TRUE_FALSE", correctValue: content.correctValue };
    case "NUMERIC":
      return {
        kind: "NUMERIC",
        correctValue: content.correctValue,
        tolerance: content.tolerance,
        toleranceType: content.toleranceType,
        unitLabel: content.unitLabel,
      };
    case "SHORT_TEXT":
      return { kind: "SHORT_TEXT", acceptedAnswers: content.acceptedAnswers };
    case "ORDERING":
      return { kind: "ORDERING", correctOrder: content.items };
    case "MATCHING":
      return {
        kind: "MATCHING",
        correctMatches: content.pairs.map((pair) => ({
          leftId: pair.leftId,
          rightId: pair.rightId,
        })),
      };
    case "HOTSPOT":
      return {
        kind: "HOTSPOT",
        correctRegions: content.regions
          .filter((r) => r.correct)
          .map((r) => ({
            label: r.label,
            x: r.x,
            y: r.y,
            width: r.width,
            height: r.height,
          })),
      };
    case "LABELING":
      return {
        kind: "LABELING",
        correctPins: content.pins.map((pin) => ({
          pinId: pin.pinId,
          label: pin.label,
        })),
      };
  }
}

function outcome(
  correctness: number,
  points: number,
  reveal: AnswerReveal,
): GradeOutcome {
  const clamped = Math.min(1, Math.max(0, correctness));
  return {
    valid: true,
    isCorrect: clamped === 1,
    correctness: clamped,
    pointsAwarded: Math.round(points * clamped),
    reveal,
  };
}

const invalid = (reason: string): GradeOutcome => ({ valid: false, reason });

function gradeMcqSingle(
  content: McqSingleContent,
  answer: { selectedOptionId: string },
  points: number,
): GradeOutcome {
  if (!content.options.some((o) => o.id === answer.selectedOptionId)) {
    return invalid("Unknown option");
  }
  return outcome(
    answer.selectedOptionId === content.correctOptionId ? 1 : 0,
    points,
    revealFor(content),
  );
}

function gradeMcqMulti(
  content: McqMultiContent,
  answer: { selectedOptionIds: string[] },
  points: number,
): GradeOutcome {
  const optionIds = new Set(content.options.map((o) => o.id));
  const selected = new Set(answer.selectedOptionIds);
  if (selected.size !== answer.selectedOptionIds.length) {
    return invalid("Duplicate selections");
  }
  if (![...selected].every((id) => optionIds.has(id))) {
    return invalid("Unknown option");
  }
  const correct = new Set(content.correctOptionIds);
  const hits = [...selected].filter((id) => correct.has(id)).length;
  const misses = selected.size - hits;

  const reveal = revealFor(content);
  if (!content.partialCredit) {
    const exact = hits === correct.size && misses === 0;
    return outcome(exact ? 1 : 0, points, reveal);
  }
  return outcome((hits - misses) / correct.size, points, reveal);
}

function gradeTrueFalse(
  content: TrueFalseContent,
  answer: { value: boolean },
  points: number,
): GradeOutcome {
  return outcome(
    answer.value === content.correctValue ? 1 : 0,
    points,
    revealFor(content),
  );
}

function gradeNumeric(
  content: NumericContent,
  answer: { value: number },
  points: number,
): GradeOutcome {
  const allowed =
    content.toleranceType === "percent"
      ? Math.abs(content.correctValue) * (content.tolerance / 100)
      : content.tolerance;
  const within = Math.abs(answer.value - content.correctValue) <= allowed;
  return outcome(within ? 1 : 0, points, revealFor(content));
}

function gradeShortText(
  content: ShortTextContent,
  answer: { text: string },
  points: number,
): GradeOutcome {
  const normalizedInput = normalizeText(answer.text, {
    caseSensitive: content.caseSensitive,
  });
  const accepted = content.acceptedAnswers.some(
    (candidate) =>
      normalizeText(candidate, { caseSensitive: content.caseSensitive }) ===
      normalizedInput,
  );
  return outcome(accepted ? 1 : 0, points, revealFor(content));
}

function gradeOrdering(
  content: OrderingContent,
  answer: { orderedIds: string[] },
  points: number,
): GradeOutcome {
  const itemIds = content.items.map((item) => item.id);
  if (
    answer.orderedIds.length !== itemIds.length ||
    new Set(answer.orderedIds).size !== answer.orderedIds.length ||
    !answer.orderedIds.every((id) => itemIds.includes(id))
  ) {
    return invalid("Answer must order every item exactly once");
  }
  const exact = answer.orderedIds.every((id, index) => id === itemIds[index]);
  return outcome(exact ? 1 : 0, points, revealFor(content));
}

function gradeMatching(
  content: MatchingContent,
  answer: { matches: Record<string, string> },
  points: number,
): GradeOutcome {
  const leftIds = content.pairs.map((pair) => pair.leftId);
  const rightIds = new Set(content.pairs.map((pair) => pair.rightId));
  const entries = Object.entries(answer.matches);

  if (entries.length !== leftIds.length) {
    return invalid("Every item must be matched");
  }
  const usedRights = new Set<string>();
  for (const [leftId, rightId] of entries) {
    if (!leftIds.includes(leftId) || !rightIds.has(rightId)) {
      return invalid("Unknown item in matches");
    }
    if (usedRights.has(rightId)) {
      return invalid("Each match target can be used only once");
    }
    usedRights.add(rightId);
  }

  const correctCount = content.pairs.filter(
    (pair) => answer.matches[pair.leftId] === pair.rightId,
  ).length;

  const reveal = revealFor(content);
  if (!content.partialCredit) {
    return outcome(correctCount === content.pairs.length ? 1 : 0, points, reveal);
  }
  return outcome(correctCount / content.pairs.length, points, reveal);
}

function gradeHotspot(
  content: HotspotContent,
  answer: { x: number; y: number },
  points: number,
): GradeOutcome {
  // Correct if the click falls inside ANY region marked correct.
  const hit = content.regions.some(
    (r) =>
      r.correct &&
      answer.x >= r.x &&
      answer.x <= r.x + r.width &&
      answer.y >= r.y &&
      answer.y <= r.y + r.height,
  );
  return outcome(hit ? 1 : 0, points, revealFor(content));
}

function gradeLabeling(
  content: LabelingContent,
  answer: { assignments: Record<string, string> },
  points: number,
): GradeOutcome {
  const pinIds = content.pins.map((pin) => pin.pinId);
  const labelIds = new Set(content.pins.map((pin) => pin.labelId));
  const entries = Object.entries(answer.assignments);

  if (entries.length !== pinIds.length) {
    return invalid("Every pin must be labeled");
  }
  const usedLabels = new Set<string>();
  for (const [pinId, labelId] of entries) {
    if (!pinIds.includes(pinId) || !labelIds.has(labelId)) {
      return invalid("Unknown pin or label");
    }
    if (usedLabels.has(labelId)) {
      return invalid("Each label can be used only once");
    }
    usedLabels.add(labelId);
  }

  const correctCount = content.pins.filter(
    (pin) => answer.assignments[pin.pinId] === pin.labelId,
  ).length;

  const reveal = revealFor(content);
  if (!content.partialCredit) {
    return outcome(correctCount === content.pins.length ? 1 : 0, points, reveal);
  }
  return outcome(correctCount / content.pins.length, points, reveal);
}

/**
 * Validates the raw answer JSON against the type's schema, then grades it
 * against the (trusted, snapshot-sourced) content.
 */
const MALFORMED = "Malformed answer for this question type";

export function gradeAnswer(
  content: QuestionContent,
  rawAnswer: unknown,
  points: number,
): GradeOutcome {
  switch (content.kind) {
    case "MCQ_SINGLE": {
      const parsed = mcqSingleAnswerSchema.safeParse(rawAnswer);
      return parsed.success
        ? gradeMcqSingle(content, parsed.data, points)
        : invalid(MALFORMED);
    }
    case "MCQ_MULTI": {
      const parsed = mcqMultiAnswerSchema.safeParse(rawAnswer);
      return parsed.success
        ? gradeMcqMulti(content, parsed.data, points)
        : invalid(MALFORMED);
    }
    case "TRUE_FALSE": {
      const parsed = trueFalseAnswerSchema.safeParse(rawAnswer);
      return parsed.success
        ? gradeTrueFalse(content, parsed.data, points)
        : invalid(MALFORMED);
    }
    case "NUMERIC": {
      const parsed = numericAnswerSchema.safeParse(rawAnswer);
      return parsed.success
        ? gradeNumeric(content, parsed.data, points)
        : invalid(MALFORMED);
    }
    case "SHORT_TEXT": {
      const parsed = shortTextAnswerSchema.safeParse(rawAnswer);
      return parsed.success
        ? gradeShortText(content, parsed.data, points)
        : invalid(MALFORMED);
    }
    case "ORDERING": {
      const parsed = orderingAnswerSchema.safeParse(rawAnswer);
      return parsed.success
        ? gradeOrdering(content, parsed.data, points)
        : invalid(MALFORMED);
    }
    case "MATCHING": {
      const parsed = matchingAnswerSchema.safeParse(rawAnswer);
      return parsed.success
        ? gradeMatching(content, parsed.data, points)
        : invalid(MALFORMED);
    }
    case "HOTSPOT": {
      const parsed = hotspotAnswerSchema.safeParse(rawAnswer);
      return parsed.success
        ? gradeHotspot(content, parsed.data, points)
        : invalid(MALFORMED);
    }
    case "LABELING": {
      const parsed = labelingAnswerSchema.safeParse(rawAnswer);
      return parsed.success
        ? gradeLabeling(content, parsed.data, points)
        : invalid(MALFORMED);
    }
  }
}
