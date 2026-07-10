import { describe, expect, it } from "vitest";

import {
  buildPlayerHtml,
  type ExportPlayerInput,
} from "@/modules/publishing/export/player-template";

function baseInput(overrides: Partial<ExportPlayerInput> = {}): ExportPlayerInput {
  return {
    slug: "test-game",
    versionNumber: 3,
    title: "Test Game",
    description: "A tiny export",
    subject: "Testing",
    audience: "Robots",
    xpLabel: "XP",
    completionMessage: "All done!",
    accentColor: "#123456",
    accentText: "#ffffff",
    showPoints: true,
    chapters: [
      {
        title: "Chapter One",
        quests: [
          {
            title: "Quest One",
            description: "Warm up",
            questions: [
              {
                nodeId: "node-1",
                type: "MCQ_SINGLE",
                stem: "Pick B",
                explanation: "Because B.",
                hint: "It rhymes with sea.",
                points: 10,
                imageDataUri: "data:image/png;base64,AAAA",
                imageAlt: "A test image",
                content: {
                  kind: "MCQ_SINGLE",
                  options: [
                    { id: "a", text: "A" },
                    { id: "b", text: "B" },
                  ],
                  correctOptionId: "b",
                  shuffleOptions: false,
                },
              },
            ],
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe("buildPlayerHtml", () => {
  it("is fully self-contained — no external resource references", () => {
    const html = buildPlayerHtml(baseInput());
    // No external stylesheets, scripts, fetches, or non-data image sources.
    expect(html).not.toMatch(/<link\s/i);
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/\bfetch\s*\(/);
    expect(html).not.toMatch(/src="https?:/i);
    expect(html).not.toMatch(/url\(https?:/i);
  });

  it("embeds the game data, grader, and theme", () => {
    const html = buildPlayerHtml(baseInput());
    expect(html).toContain("Test Game");
    expect(html).toContain("QFGrader");
    expect(html).toContain("--accent: #123456");
    expect(html).toContain("All done!");
    expect(html).toContain("data:image/png;base64,AAAA");
    expect(html).toContain('"correctOptionId":"b"');
  });

  it("escapes HTML in creator-controlled fields", () => {
    const html = buildPlayerHtml(
      baseInput({ title: '<img src=x onerror=alert(1)> & "quotes"' }),
    );
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt; &amp; &quot;quotes&quot;");
  });

  it("cannot be broken out of via </script> in question content", () => {
    const input = baseInput();
    input.chapters[0]!.quests[0]!.questions[0]!.stem =
      'Sneaky </script><script>alert("pwn")</script>';
    const html = buildPlayerHtml(input);
    // The stem lives inside the embedded JSON; every "<" must be encoded.
    expect(html).not.toContain('Sneaky </script>');
    expect(html).toContain("Sneaky \\u003c/script");
  });

  it("hides point displays when showXp is off", () => {
    const html = buildPlayerHtml(baseInput({ showPoints: false }));
    expect(html).toContain('"showPoints":false');
    expect(html).not.toContain("10 XP");
  });
});
