import { describe, expect, it } from "vitest";

import {
  validateGameForPublish,
  type DraftGameForValidation,
} from "@/modules/publishing/validation";

function validDraft(): DraftGameForValidation {
  return {
    title: "Test Game",
    subject: "Testing",
    audience: "Developers",
    themeKey: "classic",
    chapters: [
      {
        id: "ch1",
        title: "Chapter 1",
        quests: [
          {
            id: "q1",
            title: "Quest 1",
            encounterConfig: null,
            activities: [
              {
                id: "act1",
                type: "QUESTION",
                question: {
                  id: "question1",
                  type: "MCQ_SINGLE",
                  stem: "What is 2 + 2?",
                  difficulty: 1,
                  points: 10,
                  deletedAt: null,
                  content: {
                    kind: "MCQ_SINGLE",
                    options: [
                      { id: "a", text: "4" },
                      { id: "b", text: "5" },
                    ],
                    correctOptionId: "a",
                    shuffleOptions: true,
                  },
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

const codes = (draft: DraftGameForValidation) =>
  validateGameForPublish(draft).map((issue) => issue.code);

describe("validateGameForPublish", () => {
  it("passes a complete draft", () => {
    expect(validateGameForPublish(validDraft())).toEqual([]);
  });

  it("flags a missing title", () => {
    const draft = validDraft();
    draft.title = "   ";
    expect(codes(draft)).toContain("MISSING_TITLE");
  });

  it("flags an unknown theme", () => {
    const draft = validDraft();
    draft.themeKey = "not-a-theme";
    expect(codes(draft)).toContain("UNKNOWN_THEME");
  });

  it("flags a game with no chapters", () => {
    const draft = validDraft();
    draft.chapters = [];
    expect(codes(draft)).toEqual(
      expect.arrayContaining(["NO_CHAPTERS", "NO_QUESTIONS"]),
    );
  });

  it("flags a chapter with no quests", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests = [];
    expect(codes(draft)).toContain("EMPTY_CHAPTER");
  });

  it("flags an enemy image without alt text, specifically", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests[0]!.encounterConfig = {
      questionCount: null,
      requiredCorrect: null,
      maxAttempts: 1,
      enemy: { name: null, bestiaryKey: null, taunt: null, image: { assetId: "asset-1", altText: "" } },
    };
    expect(codes(draft)).toContain("BATTLE_ENEMY_IMAGE_ALT");
    expect(codes(draft)).not.toContain("INVALID_ENCOUNTER");
  });

  it("accepts a bestiary enemy with a taunt", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests[0]!.encounterConfig = {
      questionCount: null,
      requiredCorrect: null,
      maxAttempts: 1,
      enemy: { name: "Gloop", bestiaryKey: "gloop", taunt: "Blub!", image: null },
    };
    expect(validateGameForPublish(draft)).toEqual([]);
  });

  it("flags attached audio without a transcript", () => {
    const draft = validDraft();
    (draft.chapters[0]!.quests[0]!.activities[0]!.question as {
      audio?: unknown;
    }).audio = { assetId: "audio-1", transcript: "" };
    expect(codes(draft)).toContain("INVALID_AUDIO");
  });

  it("accepts attached audio with a transcript", () => {
    const draft = validDraft();
    (draft.chapters[0]!.quests[0]!.activities[0]!.question as {
      audio?: unknown;
    }).audio = { assetId: "audio-1", transcript: "Spoken words here." };
    expect(validateGameForPublish(draft)).toEqual([]);
  });

  it("flags a quest with no activities", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests[0]!.activities = [];
    expect(codes(draft)).toEqual(
      expect.arrayContaining(["EMPTY_QUEST", "NO_QUESTIONS"]),
    );
  });

  it("flags an activity whose question was deleted", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests[0]!.activities[0]!.question!.deletedAt =
      new Date();
    expect(codes(draft)).toContain("MISSING_QUESTION");
  });

  it("flags a question with an empty stem", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests[0]!.activities[0]!.question!.stem = " ";
    expect(codes(draft)).toContain("EMPTY_STEM");
  });

  it("flags invalid content (correct option missing)", () => {
    const draft = validDraft();
    const question = draft.chapters[0]!.quests[0]!.activities[0]!.question!;
    question.content = {
      kind: "MCQ_SINGLE",
      options: [
        { id: "a", text: "4" },
        { id: "b", text: "5" },
      ],
      correctOptionId: "zzz",
      shuffleOptions: true,
    };
    expect(codes(draft)).toContain("INVALID_CONTENT");
  });

  it("flags encounter configs that ask for more questions than exist", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests[0]!.encounterConfig = {
      questionCount: 5,
      requiredCorrect: null,
    };
    expect(codes(draft)).toContain("ENCOUNTER_TOO_FEW_QUESTIONS");
  });

  it("flags unreachable requiredCorrect", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests[0]!.encounterConfig = {
      questionCount: null,
      requiredCorrect: 2, // only 1 question in the quest
    };
    expect(codes(draft)).toContain("ENCOUNTER_UNREACHABLE");
  });

  it("accepts a satisfiable encounter config", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests[0]!.encounterConfig = {
      questionCount: 1,
      requiredCorrect: 1,
    };
    expect(validateGameForPublish(draft)).toEqual([]);
  });

  it("flags non-positive points", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests[0]!.activities[0]!.question!.points = 0;
    expect(codes(draft)).toContain("INVALID_POINTS");
  });

  it("accepts a video lesson whose checkpoint targets a real activity", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests[0]!.videoConfig = {
      assetId: "vid-1",
      captionsAssetId: null,
      transcript: "Narration.",
      checkpoints: [{ activityId: "act1", timeSeconds: 12 }],
    };
    expect(validateGameForPublish(draft)).toEqual([]);
  });

  it("flags a video checkpoint pointing at a missing activity", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests[0]!.videoConfig = {
      assetId: "vid-1",
      captionsAssetId: null,
      transcript: "",
      checkpoints: [{ activityId: "does-not-exist", timeSeconds: 3 }],
    };
    expect(codes(draft)).toContain("VIDEO_CHECKPOINT_ORPHANED");
  });

  it("flags a structurally invalid video config", () => {
    const draft = validDraft();
    draft.chapters[0]!.quests[0]!.videoConfig = { assetId: "" };
    expect(codes(draft)).toContain("INVALID_VIDEO");
  });
});
