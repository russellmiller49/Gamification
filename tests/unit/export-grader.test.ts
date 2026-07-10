import { describe, expect, it } from "vitest";

import type { QuestionContent } from "@/modules/questions/content-schemas";
import { gradeAnswer, type GradeOutcome } from "@/modules/runtime/grading";
import { OFFLINE_GRADER_JS } from "@/modules/publishing/export/grader-js";

/**
 * Parity suite: the offline grader shipped in exported player.html must
 * produce the same outcome as the live server grader for every question
 * type, including partial credit and invalid answers. If you change
 * grading.ts, this failing means grader-js.ts needs the same change.
 */

interface OfflineGrader {
  grade: (content: unknown, answer: unknown, points: number) => GradeOutcome;
  normalizeText: (input: string, caseSensitive: boolean) => string;
}

function loadOfflineGrader(): OfflineGrader {
  const factory = new Function(`${OFFLINE_GRADER_JS}; return QFGrader;`);
  return factory() as OfflineGrader;
}

const offline = loadOfflineGrader();

const mcqSingle: QuestionContent = {
  kind: "MCQ_SINGLE",
  options: [
    { id: "a", text: "Alpha" },
    { id: "b", text: "Beta" },
    { id: "c", text: "Gamma" },
  ],
  correctOptionId: "b",
  shuffleOptions: true,
};

const mcqMultiPartial: QuestionContent = {
  kind: "MCQ_MULTI",
  options: [
    { id: "a", text: "A" },
    { id: "b", text: "B" },
    { id: "c", text: "C" },
    { id: "d", text: "D" },
  ],
  correctOptionIds: ["a", "b"],
  partialCredit: true,
  shuffleOptions: true,
};

const mcqMultiExact: QuestionContent = {
  ...mcqMultiPartial,
  partialCredit: false,
};

const trueFalse: QuestionContent = {
  kind: "TRUE_FALSE",
  correctValue: true,
  trueLabel: "Fact",
  falseLabel: "Myth",
};

const numericAbsolute: QuestionContent = {
  kind: "NUMERIC",
  correctValue: 100,
  tolerance: 1,
  toleranceType: "absolute",
  unitLabel: "°C",
};

const numericPercent: QuestionContent = {
  kind: "NUMERIC",
  correctValue: 200,
  tolerance: 5,
  toleranceType: "percent",
  unitLabel: "",
};

const shortText: QuestionContent = {
  kind: "SHORT_TEXT",
  acceptedAnswers: ["Au", "gold"],
  caseSensitive: false,
};

const shortTextCased: QuestionContent = {
  kind: "SHORT_TEXT",
  acceptedAnswers: ["pH"],
  caseSensitive: true,
};

const ordering: QuestionContent = {
  kind: "ORDERING",
  items: [
    { id: "1", text: "Mercury" },
    { id: "2", text: "Venus" },
    { id: "3", text: "Earth" },
  ],
};

const matchingPartial: QuestionContent = {
  kind: "MATCHING",
  pairs: [
    { leftId: "l1", rightId: "r1", left: "Heart", right: "Pumps blood" },
    { leftId: "l2", rightId: "r2", left: "Lungs", right: "Exchange gases" },
    { leftId: "l3", rightId: "r3", left: "Kidney", right: "Filters blood" },
  ],
  partialCredit: true,
};

const matchingExact: QuestionContent = {
  ...matchingPartial,
  partialCredit: false,
};

interface ParityCase {
  name: string;
  content: QuestionContent;
  answer: unknown;
  points?: number;
}

const CASES: ParityCase[] = [
  { name: "mcq-single correct", content: mcqSingle, answer: { selectedOptionId: "b" } },
  { name: "mcq-single wrong", content: mcqSingle, answer: { selectedOptionId: "a" } },
  { name: "mcq-single unknown option", content: mcqSingle, answer: { selectedOptionId: "zz" } },
  { name: "mcq-multi exact hit", content: mcqMultiPartial, answer: { selectedOptionIds: ["a", "b"] } },
  { name: "mcq-multi partial hit+miss", content: mcqMultiPartial, answer: { selectedOptionIds: ["a", "c"] }, points: 10 },
  { name: "mcq-multi partial floor at 0", content: mcqMultiPartial, answer: { selectedOptionIds: ["c", "d"] } },
  { name: "mcq-multi one of two", content: mcqMultiPartial, answer: { selectedOptionIds: ["a"] }, points: 15 },
  { name: "mcq-multi empty selection", content: mcqMultiPartial, answer: { selectedOptionIds: [] } },
  { name: "mcq-multi duplicates invalid", content: mcqMultiPartial, answer: { selectedOptionIds: ["a", "a"] } },
  { name: "mcq-multi no-partial exact", content: mcqMultiExact, answer: { selectedOptionIds: ["a", "b"] } },
  { name: "mcq-multi no-partial near miss", content: mcqMultiExact, answer: { selectedOptionIds: ["a"] } },
  { name: "true-false correct", content: trueFalse, answer: { value: true } },
  { name: "true-false wrong", content: trueFalse, answer: { value: false } },
  { name: "numeric exact", content: numericAbsolute, answer: { value: 100 } },
  { name: "numeric within absolute tolerance", content: numericAbsolute, answer: { value: 100.9 } },
  { name: "numeric outside absolute tolerance", content: numericAbsolute, answer: { value: 101.5 } },
  { name: "numeric within percent tolerance", content: numericPercent, answer: { value: 209 } },
  { name: "numeric outside percent tolerance", content: numericPercent, answer: { value: 211 } },
  { name: "short-text accepted", content: shortText, answer: { text: "GOLD" } },
  { name: "short-text whitespace collapse", content: shortText, answer: { text: "  au " } },
  { name: "short-text rejected", content: shortText, answer: { text: "silver" } },
  { name: "short-text case-sensitive hit", content: shortTextCased, answer: { text: "pH" } },
  { name: "short-text case-sensitive miss", content: shortTextCased, answer: { text: "ph" } },
  { name: "ordering exact", content: ordering, answer: { orderedIds: ["1", "2", "3"] } },
  { name: "ordering wrong order", content: ordering, answer: { orderedIds: ["2", "1", "3"] } },
  { name: "ordering incomplete invalid", content: ordering, answer: { orderedIds: ["1", "2"] } },
  { name: "ordering duplicate invalid", content: ordering, answer: { orderedIds: ["1", "1", "3"] } },
  { name: "matching all correct", content: matchingPartial, answer: { matches: { l1: "r1", l2: "r2", l3: "r3" } } },
  { name: "matching partial 2 of 3", content: matchingPartial, answer: { matches: { l1: "r1", l2: "r3", l3: "r2" } }, points: 15 },
  { name: "matching zero", content: matchingPartial, answer: { matches: { l1: "r2", l2: "r3", l3: "r1" } } },
  { name: "matching incomplete invalid", content: matchingPartial, answer: { matches: { l1: "r1" } } },
  { name: "matching reused right invalid", content: matchingPartial, answer: { matches: { l1: "r1", l2: "r1", l3: "r3" } } },
  { name: "matching no-partial near miss", content: matchingExact, answer: { matches: { l1: "r1", l2: "r2", l3: "r1" } } },
];

describe("offline grader parity with the live grader", () => {
  for (const parityCase of CASES) {
    it(parityCase.name, () => {
      const points = parityCase.points ?? 10;
      const live = gradeAnswer(parityCase.content, parityCase.answer, points);
      const packaged = offline.grade(parityCase.content, parityCase.answer, points);

      expect(packaged.valid).toBe(live.valid);
      if (live.valid && packaged.valid) {
        expect(packaged.isCorrect).toBe(live.isCorrect);
        expect(packaged.correctness).toBeCloseTo(live.correctness, 10);
        expect(packaged.pointsAwarded).toBe(live.pointsAwarded);
      }
    });
  }

  it("normalizes text the same way", () => {
    const samples: [string, boolean][] = [
      ["  Hello   World ", false],
      ["ＦＵＬＬｗｉｄｔｈ", false],
      ["CôTe", true],
      ["CôTe", false],
    ];
    for (const [input] of samples) {
      expect(offline.normalizeText(input, false)).toBe(
        input.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase(),
      );
      expect(offline.normalizeText(input, true)).toBe(
        input.normalize("NFKC").trim().replace(/\s+/g, " "),
      );
    }
  });
});
