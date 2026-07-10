import { describe, expect, it } from "vitest";

import { gradeMcqSingle } from "@/modules/runtime/grading";

const question = {
  options: [
    { id: "opt-a", text: "Right answer" },
    { id: "opt-b", text: "Wrong answer" },
  ],
  correctOptionId: "opt-a",
  points: 25,
};

describe("gradeMcqSingle", () => {
  it("awards full points for the correct option", () => {
    const result = gradeMcqSingle(question, "opt-a");
    expect(result).toEqual({ valid: true, isCorrect: true, pointsAwarded: 25 });
  });

  it("awards zero points for a wrong option", () => {
    const result = gradeMcqSingle(question, "opt-b");
    expect(result).toEqual({
      valid: true,
      isCorrect: false,
      pointsAwarded: 0,
    });
  });

  it("rejects an option id that is not part of the question", () => {
    expect(gradeMcqSingle(question, "opt-zzz")).toEqual({ valid: false });
  });

  it("rejects the empty string", () => {
    expect(gradeMcqSingle(question, "")).toEqual({ valid: false });
  });
});
