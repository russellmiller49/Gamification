import { describe, expect, it } from "vitest";

import type { QuestionContent } from "@/modules/questions/content-schemas";
import {
  buildCsvTemplate,
  buildJsonTemplate,
  parseCsvImport,
  parseJsonImport,
  questionsToCsv,
  questionsToJson,
} from "@/modules/questions/porting";

const mcqContent: QuestionContent = {
  kind: "MCQ_SINGLE",
  options: [
    { id: "a", text: "3" },
    { id: "b", text: "4" },
  ],
  correctOptionId: "b",
  shuffleOptions: true,
};

const orderingContent: QuestionContent = {
  kind: "ORDERING",
  items: [
    { id: "i1", text: "First" },
    { id: "i2", text: "Second" },
  ],
};

const exportable = (content: QuestionContent) => ({
  stem: "Stem?",
  explanation: "Because.",
  hint: null,
  difficulty: 2,
  points: 10,
  tags: ["math"],
  content,
});

describe("templates", () => {
  it("CSV template imports cleanly", () => {
    const result = parseCsvImport(buildCsvTemplate());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.questions).toHaveLength(5);
      expect(result.questions.map((q) => q.typePayload.kind)).toEqual([
        "MCQ_SINGLE",
        "MCQ_MULTI",
        "TRUE_FALSE",
        "NUMERIC",
        "SHORT_TEXT",
      ]);
    }
  });

  it("JSON template imports cleanly (ordering + matching)", () => {
    const result = parseJsonImport(buildJsonTemplate());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.questions.map((q) => q.typePayload.kind)).toEqual([
        "ORDERING",
        "MATCHING",
      ]);
    }
  });
});

describe("round trips", () => {
  it("JSON export → import preserves every question", () => {
    const json = questionsToJson([
      exportable(mcqContent),
      exportable(orderingContent),
    ]);
    const result = parseJsonImport(json);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.questions).toHaveLength(2);
      expect(result.questions[0]!.stem).toBe("Stem?");
      expect(result.questions[1]!.typePayload.kind).toBe("ORDERING");
    }
  });

  it("CSV export → import preserves flat questions and skips ordering", () => {
    const { csv, skipped } = questionsToCsv([
      exportable(mcqContent),
      exportable(orderingContent),
    ]);
    expect(skipped).toBe(1);
    const result = parseCsvImport(csv);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.questions).toHaveLength(1);
      const payload = result.questions[0]!.typePayload;
      expect(payload.kind).toBe("MCQ_SINGLE");
      if (payload.kind === "MCQ_SINGLE") {
        expect(payload.options.map((o) => o.text)).toEqual(["3", "4"]);
        expect(payload.correctIndex).toBe(1);
      }
    }
  });
});

describe("import validation", () => {
  it("reports row-level CSV errors with row numbers", () => {
    const csv = [
      "type,stem,explanation,difficulty,points,options,correct,tolerance,tolerance_type,unit,flags",
      'MCQ_SINGLE,Good question,,1,10,"a|b|c",2,,,,',
      'MCQ_SINGLE,Bad correct index,,1,10,"a|b",9,,,,',
      "NUMERIC,Bad number,,1,10,,not-a-number,,,,",
    ].join("\n");
    const result = parseCsvImport(csv);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.map((e) => e.row)).toEqual([3, 4]);
    }
  });

  it("rejects unknown CSV types with guidance", () => {
    const csv = [
      "type,stem,explanation,difficulty,points,options,correct,tolerance,tolerance_type,unit,flags",
      "MATCHING,Not in CSV,,1,10,,x,,,,",
    ].join("\n");
    const result = parseCsvImport(csv);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]!.message).toContain("Use JSON");
    }
  });

  it("rejects malformed JSON envelopes", () => {
    expect(parseJsonImport("not json").ok).toBe(false);
    expect(parseJsonImport('{"format":"wrong"}').ok).toBe(false);
    const missingPayload = JSON.stringify({
      format: "questforge-questions",
      version: 1,
      questions: [{ stem: "No payload" }],
    });
    const result = parseJsonImport(missingPayload);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]!.row).toBe(1);
    }
  });
});
