import { z } from "zod";

/**
 * Per-quest video lesson. The quest plays a video first; at each checkpoint
 * timestamp the video pauses and surfaces one of the quest's OWN question
 * activities (bound by activityId). Answering resumes playback. Because
 * checkpoints reference existing question activities, the plan / grading /
 * quest-satisfaction machinery is entirely unchanged — the video only
 * controls WHEN those questions appear.
 */

export const videoCheckpointSchema = z.object({
  /** The quest question activity surfaced at this timestamp. */
  activityId: z.string().min(1),
  timeSeconds: z.number().min(0).max(36000),
});

export const videoConfigSchema = z.object({
  assetId: z.string().min(1),
  /** WebVTT captions asset (accessibility). */
  captionsAssetId: z.string().min(1).nullable().default(null),
  /** Plain-text transcript (accessibility). */
  transcript: z.string().trim().max(20000).default(""),
  checkpoints: z.array(videoCheckpointSchema).max(30).default([]),
});

export type VideoConfig = z.infer<typeof videoConfigSchema>;
export type VideoCheckpoint = z.infer<typeof videoCheckpointSchema>;

export function parseVideoConfig(raw: unknown): VideoConfig | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const parsed = videoConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
