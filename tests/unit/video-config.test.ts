import { describe, expect, it } from "vitest";

import { parseVideoConfig, videoConfigSchema } from "@/modules/games/video";

describe("videoConfigSchema", () => {
  it("applies defaults for optional fields", () => {
    const parsed = videoConfigSchema.parse({ assetId: "vid-1" });
    expect(parsed).toEqual({
      assetId: "vid-1",
      captionsAssetId: null,
      transcript: "",
      checkpoints: [],
    });
  });

  it("keeps captions, transcript, and checkpoints", () => {
    const parsed = videoConfigSchema.parse({
      assetId: "vid-1",
      captionsAssetId: "cap-1",
      transcript: "  narration  ",
      checkpoints: [
        { activityId: "act1", timeSeconds: 5 },
        { activityId: "act2", timeSeconds: 30 },
      ],
    });
    expect(parsed.captionsAssetId).toBe("cap-1");
    expect(parsed.transcript).toBe("narration"); // trimmed
    expect(parsed.checkpoints).toHaveLength(2);
  });

  it("rejects an empty assetId and negative timestamps", () => {
    expect(videoConfigSchema.safeParse({ assetId: "" }).success).toBe(false);
    expect(
      videoConfigSchema.safeParse({
        assetId: "vid-1",
        checkpoints: [{ activityId: "act1", timeSeconds: -1 }],
      }).success,
    ).toBe(false);
  });
});

describe("parseVideoConfig", () => {
  it("returns null for null/undefined/invalid input", () => {
    expect(parseVideoConfig(null)).toBeNull();
    expect(parseVideoConfig(undefined)).toBeNull();
    expect(parseVideoConfig({ nope: true })).toBeNull();
  });

  it("round-trips a valid config", () => {
    const config = {
      assetId: "vid-1",
      captionsAssetId: "cap-1",
      transcript: "narration",
      checkpoints: [{ activityId: "act1", timeSeconds: 8 }],
    };
    expect(parseVideoConfig(config)).toEqual(config);
  });
});
