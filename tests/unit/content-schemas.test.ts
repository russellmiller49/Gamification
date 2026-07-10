import { describe, expect, it } from "vitest";

import {
  mcqSingleContentSchema,
  questionContentSchema,
} from "@/modules/questions/content-schemas";

const validContent = {
  kind: "MCQ_SINGLE",
  options: [
    { id: "a", text: "Option A" },
    { id: "b", text: "Option B" },
  ],
  correctOptionId: "a",
  shuffleOptions: true,
};

describe("mcqSingleContentSchema", () => {
  it("accepts valid content", () => {
    expect(mcqSingleContentSchema.parse(validContent)).toEqual(validContent);
  });

  it("defaults shuffleOptions to true", () => {
    const { shuffleOptions, ...rest } = validContent;
    void shuffleOptions;
    expect(mcqSingleContentSchema.parse(rest).shuffleOptions).toBe(true);
  });

  it("rejects a correctOptionId that matches no option", () => {
    expect(
      mcqSingleContentSchema.safeParse({
        ...validContent,
        correctOptionId: "nope",
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate option ids", () => {
    expect(
      mcqSingleContentSchema.safeParse({
        ...validContent,
        options: [
          { id: "a", text: "One" },
          { id: "a", text: "Two" },
        ],
      }).success,
    ).toBe(false);
  });

  it("rejects fewer than two options", () => {
    expect(
      mcqSingleContentSchema.safeParse({
        ...validContent,
        options: [{ id: "a", text: "Only" }],
      }).success,
    ).toBe(false);
  });

  it("rejects more than eight options", () => {
    const options = Array.from({ length: 9 }, (_, i) => ({
      id: `id-${i}`,
      text: `Option ${i}`,
    }));
    expect(
      mcqSingleContentSchema.safeParse({ ...validContent, options }).success,
    ).toBe(false);
  });

  it("rejects empty option text", () => {
    expect(
      mcqSingleContentSchema.safeParse({
        ...validContent,
        options: [
          { id: "a", text: "" },
          { id: "b", text: "B" },
        ],
      }).success,
    ).toBe(false);
  });
});

describe("questionContentSchema (discriminated union)", () => {
  it("routes MCQ_SINGLE through the union", () => {
    expect(questionContentSchema.parse(validContent).kind).toBe("MCQ_SINGLE");
  });

  it("rejects unknown kinds", () => {
    expect(
      questionContentSchema.safeParse({ ...validContent, kind: "UNKNOWN" })
        .success,
    ).toBe(false);
  });
});
