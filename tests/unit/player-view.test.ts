import { describe, expect, it } from "vitest";

import type { GameDefinition } from "@/modules/publishing/definition";
import type { QuestionContent } from "@/modules/questions/content-schemas";
import { toPlayerView } from "@/modules/runtime/player-view";

function definitionWith(content: QuestionContent): GameDefinition {
  return {
    schemaVersion: 2,
    game: {
      gameId: "g1",
      title: "Game",
      slug: "game",
      subject: "Math",
      audience: "Kids",
      description: "",
      themeKey: "classic",
      themeConfig: {
        accentColor: null,
        backgroundColor: null,
        xpLabel: null,
        completionMessage: null,
      },
      map: null,
      mechanics: {
        showXp: true,
        levels: { enabled: false, thresholds: [{ name: "Novice", xp: 0 }] },
        focusModeEnabled: false,
        battle: { enabled: false },
      },
    },
    totals: { chapters: 1, quests: 1, activities: 1, maxScore: 10, maxXp: 50 },
    chapters: [
      {
        id: "ch1",
        title: "Chapter",
        description: "",
        order: 0,
        quests: [
          {
            id: "q1",
            title: "Quest",
            description: "",
            order: 0,
            xpReward: 50,
            encounter: {
              questionCount: null,
              requiredCorrect: null,
              maxAttempts: 1,
              enemy: null,
            },
            video: null,
            activities: [
              {
                id: "act1",
                type: "QUESTION",
                order: 0,
                question: {
                  questionId: "qq1",
                  questionVersionId: "qv1",
                  versionNumber: 1,
                  type: content.kind,
                  stem: "Stem",
                  explanation: "Secret explanation",
                  hint: null,
                  difficulty: 1,
                  points: 10,
                  image: null,
                  audio: null,
                  content,
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

const mcqContent: QuestionContent = {
  kind: "MCQ_SINGLE",
  options: [
    { id: "a", text: "A" },
    { id: "b", text: "B" },
    { id: "c", text: "C" },
    { id: "d", text: "D" },
  ],
  correctOptionId: "a",
  shuffleOptions: true,
};

function firstQuestion(view: ReturnType<typeof toPlayerView>) {
  return view.chapters[0]!.quests[0]!.activities[0]!.question;
}

describe("toPlayerView — answer stripping", () => {
  it("never serializes grading data for any type", () => {
    const contents: QuestionContent[] = [
      mcqContent,
      {
        kind: "MCQ_MULTI",
        options: mcqContent.kind === "MCQ_SINGLE" ? mcqContent.options : [],
        correctOptionIds: ["a", "b"],
        shuffleOptions: true,
        partialCredit: true,
      },
      { kind: "TRUE_FALSE", correctValue: true, trueLabel: "T", falseLabel: "F" },
      {
        kind: "NUMERIC",
        correctValue: 42,
        tolerance: 1,
        toleranceType: "absolute",
        unitLabel: "kg",
      },
      {
        kind: "SHORT_TEXT",
        acceptedAnswers: ["secret answer"],
        caseSensitive: false,
      },
      {
        kind: "ORDERING",
        items: [
          { id: "i1", text: "One" },
          { id: "i2", text: "Two" },
          { id: "i3", text: "Three" },
        ],
      },
      {
        kind: "MATCHING",
        pairs: [
          { leftId: "l1", rightId: "r1", left: "L1", right: "R1" },
          { leftId: "l2", rightId: "r2", left: "L2", right: "R2" },
        ],
        partialCredit: true,
      },
      {
        kind: "HOTSPOT",
        regions: [
          { id: "reg1", label: "SECRET_REGION", x: 40, y: 40, width: 20, height: 20, correct: true },
        ],
      },
      {
        kind: "LABELING",
        pins: [
          { pinId: "p1", labelId: "lab1", label: "Heart", x: 10, y: 10 },
          { pinId: "p2", labelId: "lab2", label: "Lung", x: 20, y: 20 },
        ],
        partialCredit: true,
      },
    ];

    for (const content of contents) {
      const serialized = JSON.stringify(
        toPlayerView(definitionWith(content), "seed"),
      );
      expect(serialized).not.toContain("correctOptionId");
      expect(serialized).not.toContain("correctOptionIds");
      expect(serialized).not.toContain("correctValue");
      expect(serialized).not.toContain("acceptedAnswers");
      expect(serialized).not.toContain("tolerance");
      expect(serialized).not.toContain("Secret explanation");
      expect(serialized).not.toContain("secret answer");
      expect(serialized).not.toContain("explanation");
      // HOTSPOT: region geometry (the answer) and the correct flag never ship.
      expect(serialized).not.toContain("SECRET_REGION");
      expect(serialized).not.toContain("width");
      // (The LABELING pin→label binding leak is covered precisely below —
      // the label bank legitimately carries labelId+text; what must never
      // ship is a labelId ON a pin.)
    }
  });

  it("HOTSPOT ships only a region count; LABELING keeps pins but not their labels", () => {
    const hotspot = toPlayerView(
      definitionWith({
        kind: "HOTSPOT",
        regions: [
          { id: "r1", label: "A", x: 0, y: 0, width: 10, height: 10, correct: true },
          { id: "r2", label: "B", x: 20, y: 20, width: 10, height: 10, correct: false },
        ],
      }),
      "seed",
    );
    const hsContent =
      hotspot.chapters[0]!.quests[0]!.activities[0]!.question.content;
    expect(hsContent).toEqual({ kind: "HOTSPOT", regionCount: 2 });

    const labeling = toPlayerView(
      definitionWith({
        kind: "LABELING",
        pins: [
          { pinId: "p1", labelId: "l1", label: "Heart", x: 10, y: 10 },
          { pinId: "p2", labelId: "l2", label: "Lung", x: 20, y: 20 },
        ],
        partialCredit: true,
      }),
      "seed",
    );
    const lbContent =
      labeling.chapters[0]!.quests[0]!.activities[0]!.question.content;
    if (lbContent.kind !== "LABELING") {
      throw new Error("expected LABELING");
    }
    // Pins carry positions but no label text.
    expect(lbContent.pins).toHaveLength(2);
    expect(JSON.stringify(lbContent.pins)).not.toContain("Heart");
    // The label bank has both texts (shuffled), but not bound to pins.
    expect(lbContent.labels.map((l) => l.text).sort()).toEqual(["Heart", "Lung"]);
  });
});

describe("toPlayerView — battle enemy projection", () => {
  it("carries the enemy config (no grading data) and leaves imageUrl unresolved", () => {
    const definition = definitionWith(mcqContent);
    definition.chapters[0]!.quests[0]!.encounter.enemy = {
      name: "Nebula Leviathan",
      bestiaryKey: "void-serpent",
      image: null,
      taunt: "No specimen escapes my lab…",
      boss: true,
    };
    const view = toPlayerView(definition, "seed");
    expect(view.chapters[0]!.quests[0]!.enemy).toEqual({
      name: "Nebula Leviathan",
      bestiaryKey: "void-serpent",
      taunt: "No specimen escapes my lab…",
      boss: true,
      imageAssetId: null,
      imageAlt: null,
      imageUrl: null,
    });
    // Still nothing secret in the serialized view.
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("correctOptionId");
  });

  it("projects null for quests without an enemy", () => {
    const view = toPlayerView(definitionWith(mcqContent), "seed");
    expect(view.chapters[0]!.quests[0]!.enemy).toBeNull();
  });
});

describe("toPlayerView — choice shuffling", () => {
  it("keeps every option exactly once when shuffling", () => {
    const view = toPlayerView(definitionWith(mcqContent), "session-1");
    const content = firstQuestion(view).content;
    if (content.kind !== "MCQ_SINGLE") {
      throw new Error("wrong kind");
    }
    expect(content.options.map((o) => o.id).sort()).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("is deterministic per seed and varies across seeds", () => {
    const order = (seed: string) => {
      const content = firstQuestion(
        toPlayerView(definitionWith(mcqContent), seed),
      ).content;
      return content.kind === "MCQ_SINGLE"
        ? content.options.map((o) => o.id).join(",")
        : "";
    };
    expect(order("s1")).toBe(order("s1"));
    const distinct = new Set(["s1", "s2", "s3", "s4", "s5", "s6"].map(order));
    expect(distinct.size).toBeGreaterThan(1);
  });

  it("preserves authored order when shuffling is disabled", () => {
    const view = toPlayerView(
      definitionWith({ ...mcqContent, shuffleOptions: false }),
      "session-1",
    );
    const content = firstQuestion(view).content;
    if (content.kind !== "MCQ_SINGLE") {
      throw new Error("wrong kind");
    }
    expect(content.options.map((o) => o.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("toPlayerView — ordering never leaks the correct order", () => {
  const orderingContent: QuestionContent = {
    kind: "ORDERING",
    items: [
      { id: "i1", text: "One" },
      { id: "i2", text: "Two" },
      { id: "i3", text: "Three" },
      { id: "i4", text: "Four" },
    ],
  };

  it("ships items in a non-identity permutation for many seeds", () => {
    for (let i = 0; i < 25; i += 1) {
      const content = firstQuestion(
        toPlayerView(definitionWith(orderingContent), `seed-${i}`),
      ).content;
      if (content.kind !== "ORDERING") {
        throw new Error("wrong kind");
      }
      expect(content.items.map((item) => item.id)).not.toEqual([
        "i1",
        "i2",
        "i3",
        "i4",
      ]);
      expect(content.items.map((item) => item.id).sort()).toEqual([
        "i1",
        "i2",
        "i3",
        "i4",
      ]);
    }
  });
});

describe("toPlayerView — matching never leaks pairing", () => {
  const matchingContent: QuestionContent = {
    kind: "MATCHING",
    pairs: [
      { leftId: "l1", rightId: "r1", left: "France", right: "Paris" },
      { leftId: "l2", rightId: "r2", left: "Japan", right: "Tokyo" },
      { leftId: "l3", rightId: "r3", left: "Kenya", right: "Nairobi" },
    ],
    partialCredit: true,
  };

  it("left and right ids are disjoint and rights are not aligned", () => {
    const content = firstQuestion(
      toPlayerView(definitionWith(matchingContent), "seed-x"),
    ).content;
    if (content.kind !== "MATCHING") {
      throw new Error("wrong kind");
    }
    const leftIds = new Set(content.lefts.map((l) => l.id));
    for (const right of content.rights) {
      expect(leftIds.has(right.id)).toBe(false);
    }
    // Rights must not sit in pair order (which would visually leak matches).
    expect(content.rights.map((r) => r.id)).not.toEqual(["r1", "r2", "r3"]);
  });
});
