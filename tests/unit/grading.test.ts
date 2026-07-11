import { describe, expect, it } from "vitest";

import type {
  MatchingContent,
  McqMultiContent,
  McqSingleContent,
  NumericContent,
  OrderingContent,
  ShortTextContent,
  TrueFalseContent,
} from "@/modules/questions/content-schemas";
import { gradeAnswer } from "@/modules/runtime/grading";

const POINTS = 20;

describe("gradeAnswer / MCQ_SINGLE", () => {
  const content: McqSingleContent = {
    kind: "MCQ_SINGLE",
    options: [
      { id: "a", text: "Right" },
      { id: "b", text: "Wrong" },
    ],
    correctOptionId: "a",
    shuffleOptions: true,
  };

  it("full points for the correct option", () => {
    const result = gradeAnswer(content, { selectedOptionId: "a" }, POINTS);
    expect(result).toMatchObject({
      valid: true,
      isCorrect: true,
      correctness: 1,
      pointsAwarded: POINTS,
    });
  });

  it("zero for a wrong option, reveal carries the correct id", () => {
    const result = gradeAnswer(content, { selectedOptionId: "b" }, POINTS);
    expect(result).toMatchObject({
      valid: true,
      isCorrect: false,
      pointsAwarded: 0,
      reveal: { kind: "MCQ_SINGLE", correctOptionId: "a" },
    });
  });

  it("rejects unknown options and malformed payloads", () => {
    expect(gradeAnswer(content, { selectedOptionId: "zzz" }, POINTS).valid).toBe(
      false,
    );
    expect(gradeAnswer(content, { value: true }, POINTS).valid).toBe(false);
    expect(gradeAnswer(content, null, POINTS).valid).toBe(false);
  });
});

describe("gradeAnswer / MCQ_MULTI", () => {
  const base: McqMultiContent = {
    kind: "MCQ_MULTI",
    options: [
      { id: "a", text: "A" },
      { id: "b", text: "B" },
      { id: "c", text: "C" },
      { id: "d", text: "D" },
    ],
    correctOptionIds: ["a", "b"],
    shuffleOptions: true,
    partialCredit: false,
  };

  it("all-or-nothing: exact set → full, superset → zero", () => {
    expect(
      gradeAnswer(base, { selectedOptionIds: ["b", "a"] }, POINTS),
    ).toMatchObject({ isCorrect: true, pointsAwarded: POINTS });
    expect(
      gradeAnswer(base, { selectedOptionIds: ["a", "b", "c"] }, POINTS),
    ).toMatchObject({ isCorrect: false, pointsAwarded: 0 });
  });

  it("partial credit: hits minus misses over correct count, floored at zero", () => {
    const partial: McqMultiContent = { ...base, partialCredit: true };
    // 1 hit, 0 misses of 2 correct → 0.5 → 10 points
    expect(
      gradeAnswer(partial, { selectedOptionIds: ["a"] }, POINTS),
    ).toMatchObject({ isCorrect: false, correctness: 0.5, pointsAwarded: 10 });
    // 2 hits, 1 miss → (2-1)/2 = 0.5
    expect(
      gradeAnswer(partial, { selectedOptionIds: ["a", "b", "c"] }, POINTS),
    ).toMatchObject({ correctness: 0.5 });
    // only misses → clamped to 0
    expect(
      gradeAnswer(partial, { selectedOptionIds: ["c", "d"] }, POINTS),
    ).toMatchObject({ correctness: 0, pointsAwarded: 0 });
  });

  it("rejects duplicates and unknown ids", () => {
    expect(
      gradeAnswer(base, { selectedOptionIds: ["a", "a"] }, POINTS).valid,
    ).toBe(false);
    expect(
      gradeAnswer(base, { selectedOptionIds: ["a", "zzz"] }, POINTS).valid,
    ).toBe(false);
  });
});

describe("gradeAnswer / TRUE_FALSE", () => {
  const content: TrueFalseContent = {
    kind: "TRUE_FALSE",
    correctValue: false,
    trueLabel: "Fact",
    falseLabel: "Myth",
  };

  it("grades boolean answers", () => {
    expect(gradeAnswer(content, { value: false }, POINTS)).toMatchObject({
      isCorrect: true,
    });
    expect(gradeAnswer(content, { value: true }, POINTS)).toMatchObject({
      isCorrect: false,
      reveal: { kind: "TRUE_FALSE", correctValue: false },
    });
  });
});

describe("gradeAnswer / NUMERIC tolerance", () => {
  const absolute: NumericContent = {
    kind: "NUMERIC",
    correctValue: 100,
    tolerance: 5,
    toleranceType: "absolute",
    unitLabel: "mmHg",
  };

  it("accepts values inside the absolute band, inclusive", () => {
    expect(gradeAnswer(absolute, { value: 105 }, POINTS)).toMatchObject({
      isCorrect: true,
    });
    expect(gradeAnswer(absolute, { value: 95 }, POINTS)).toMatchObject({
      isCorrect: true,
    });
    expect(gradeAnswer(absolute, { value: 105.01 }, POINTS)).toMatchObject({
      isCorrect: false,
    });
  });

  it("percent tolerance scales with the correct value", () => {
    const percent: NumericContent = {
      ...absolute,
      tolerance: 10,
      toleranceType: "percent",
    };
    expect(gradeAnswer(percent, { value: 109.9 }, POINTS)).toMatchObject({
      isCorrect: true,
    });
    expect(gradeAnswer(percent, { value: 111 }, POINTS)).toMatchObject({
      isCorrect: false,
    });
  });

  it("zero tolerance requires an exact match", () => {
    const exact: NumericContent = { ...absolute, tolerance: 0 };
    expect(gradeAnswer(exact, { value: 100 }, POINTS)).toMatchObject({
      isCorrect: true,
    });
    expect(gradeAnswer(exact, { value: 100.0001 }, POINTS)).toMatchObject({
      isCorrect: false,
    });
  });

  it("rejects non-numeric payloads", () => {
    expect(gradeAnswer(absolute, { value: "100" }, POINTS).valid).toBe(false);
    expect(gradeAnswer(absolute, { value: Infinity }, POINTS).valid).toBe(false);
  });
});

describe("gradeAnswer / SHORT_TEXT normalization + accepted answers", () => {
  const content: ShortTextContent = {
    kind: "SHORT_TEXT",
    acceptedAnswers: ["Mitochondria", "the mitochondrion"],
    caseSensitive: false,
  };

  it("accepts any accepted answer", () => {
    expect(
      gradeAnswer(content, { text: "the mitochondrion" }, POINTS),
    ).toMatchObject({ isCorrect: true });
  });

  it("normalizes case and whitespace", () => {
    expect(
      gradeAnswer(content, { text: "  MITOCHONDRIA  " }, POINTS),
    ).toMatchObject({ isCorrect: true });
    expect(
      gradeAnswer(content, { text: "the   mitochondrion" }, POINTS),
    ).toMatchObject({ isCorrect: true });
  });

  it("respects case sensitivity when enabled", () => {
    const sensitive: ShortTextContent = { ...content, caseSensitive: true };
    expect(
      gradeAnswer(sensitive, { text: "mitochondria" }, POINTS),
    ).toMatchObject({ isCorrect: false });
    expect(
      gradeAnswer(sensitive, { text: "Mitochondria" }, POINTS),
    ).toMatchObject({ isCorrect: true });
  });

  it("preserves diacritics (language content depends on them)", () => {
    const accents: ShortTextContent = {
      kind: "SHORT_TEXT",
      acceptedAnswers: ["côte"],
      caseSensitive: false,
    };
    expect(gradeAnswer(accents, { text: "cote" }, POINTS)).toMatchObject({
      isCorrect: false,
    });
    expect(gradeAnswer(accents, { text: "CÔTE" }, POINTS)).toMatchObject({
      isCorrect: true,
    });
  });
});

describe("gradeAnswer / ORDERING", () => {
  const content: OrderingContent = {
    kind: "ORDERING",
    items: [
      { id: "one", text: "First" },
      { id: "two", text: "Second" },
      { id: "three", text: "Third" },
    ],
  };

  it("full credit only for the exact order", () => {
    expect(
      gradeAnswer(content, { orderedIds: ["one", "two", "three"] }, POINTS),
    ).toMatchObject({ isCorrect: true, pointsAwarded: POINTS });
    expect(
      gradeAnswer(content, { orderedIds: ["two", "one", "three"] }, POINTS),
    ).toMatchObject({ isCorrect: false, pointsAwarded: 0 });
  });

  it("rejects incomplete or duplicated orderings", () => {
    expect(
      gradeAnswer(content, { orderedIds: ["one", "two"] }, POINTS).valid,
    ).toBe(false);
    expect(
      gradeAnswer(content, { orderedIds: ["one", "one", "three"] }, POINTS)
        .valid,
    ).toBe(false);
  });
});

describe("gradeAnswer / MATCHING", () => {
  const content: MatchingContent = {
    kind: "MATCHING",
    pairs: [
      { leftId: "l1", rightId: "r1", left: "France", right: "Paris" },
      { leftId: "l2", rightId: "r2", left: "Japan", right: "Tokyo" },
      { leftId: "l3", rightId: "r3", left: "Kenya", right: "Nairobi" },
    ],
    partialCredit: true,
  };

  it("full credit for all pairs, partial credit per pair", () => {
    expect(
      gradeAnswer(
        content,
        { matches: { l1: "r1", l2: "r2", l3: "r3" } },
        30,
      ),
    ).toMatchObject({ isCorrect: true, pointsAwarded: 30 });
    expect(
      gradeAnswer(
        content,
        { matches: { l1: "r1", l2: "r3", l3: "r2" } },
        30,
      ),
    ).toMatchObject({ isCorrect: false, correctness: 1 / 3, pointsAwarded: 10 });
  });

  it("all-or-nothing when partial credit is off", () => {
    const strict: MatchingContent = { ...content, partialCredit: false };
    expect(
      gradeAnswer(strict, { matches: { l1: "r1", l2: "r3", l3: "r2" } }, 30),
    ).toMatchObject({ isCorrect: false, pointsAwarded: 0 });
  });

  it("rejects incomplete matches and reused targets", () => {
    expect(
      gradeAnswer(content, { matches: { l1: "r1" } }, POINTS).valid,
    ).toBe(false);
    expect(
      gradeAnswer(content, { matches: { l1: "r1", l2: "r1", l3: "r3" } }, POINTS)
        .valid,
    ).toBe(false);
    expect(
      gradeAnswer(content, { matches: { l1: "r1", l2: "r2", l3: "zzz" } }, POINTS)
        .valid,
    ).toBe(false);
  });
});

describe("gradeAnswer / HOTSPOT", () => {
  const content = {
    kind: "HOTSPOT" as const,
    regions: [
      { id: "r1", label: "Nucleus", x: 40, y: 40, width: 20, height: 20, correct: true },
      { id: "r2", label: "Membrane", x: 0, y: 0, width: 10, height: 10, correct: false },
    ],
  };

  it("is correct when the click lands inside a correct region", () => {
    expect(gradeAnswer(content, { x: 50, y: 50 }, 10)).toMatchObject({
      isCorrect: true,
      pointsAwarded: 10,
    });
  });

  it("is wrong for a click inside a non-correct region or empty space", () => {
    expect(gradeAnswer(content, { x: 5, y: 5 }, 10)).toMatchObject({
      isCorrect: false,
      pointsAwarded: 0,
    });
    expect(gradeAnswer(content, { x: 90, y: 90 }, 10)).toMatchObject({
      isCorrect: false,
    });
  });

  it("boundary clicks on a correct region count", () => {
    expect(gradeAnswer(content, { x: 40, y: 40 }, 10)).toMatchObject({
      isCorrect: true,
    });
    expect(gradeAnswer(content, { x: 60, y: 60 }, 10)).toMatchObject({
      isCorrect: true,
    });
  });

  it("rejects malformed answers", () => {
    expect(gradeAnswer(content, { x: 200, y: 50 }, 10).valid).toBe(false);
    expect(gradeAnswer(content, { selectedOptionId: "a" }, 10).valid).toBe(false);
  });
});

describe("gradeAnswer / LABELING", () => {
  const content = {
    kind: "LABELING" as const,
    pins: [
      { pinId: "p1", labelId: "l1", label: "Heart", x: 10, y: 10 },
      { pinId: "p2", labelId: "l2", label: "Lung", x: 20, y: 20 },
      { pinId: "p3", labelId: "l3", label: "Liver", x: 30, y: 30 },
    ],
    partialCredit: true,
  };

  it("is fully correct when every pin gets its label", () => {
    expect(
      gradeAnswer(content, { assignments: { p1: "l1", p2: "l2", p3: "l3" } }, 30),
    ).toMatchObject({ isCorrect: true, pointsAwarded: 30 });
  });

  it("awards partial credit for a fraction correct", () => {
    expect(
      gradeAnswer(content, { assignments: { p1: "l1", p2: "l3", p3: "l2" } }, 30),
    ).toMatchObject({ isCorrect: false, correctness: 1 / 3, pointsAwarded: 10 });
  });

  it("all-or-nothing when partial credit is off", () => {
    const strict = { ...content, partialCredit: false };
    expect(
      gradeAnswer(strict, { assignments: { p1: "l1", p2: "l3", p3: "l2" } }, 30),
    ).toMatchObject({ isCorrect: false, pointsAwarded: 0 });
  });

  it("rejects incomplete assignments and reused labels", () => {
    expect(
      gradeAnswer(content, { assignments: { p1: "l1" } }, 30).valid,
    ).toBe(false);
    expect(
      gradeAnswer(content, { assignments: { p1: "l1", p2: "l1", p3: "l3" } }, 30)
        .valid,
    ).toBe(false);
  });
});
