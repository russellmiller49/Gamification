"use client";

import { useEffect, useRef } from "react";

import type { RuntimeTheme } from "@/modules/games/themes";

export interface VideoCheckpointItem {
  activityNodeId: string;
  timeSeconds: number;
}

interface VideoLessonProps {
  title: string;
  videoUrl: string;
  captionsUrl: string | null;
  transcript: string;
  /** Sorted ascending by timeSeconds; each pauses to surface a question. */
  checkpoints: VideoCheckpointItem[];
  /** True while a checkpoint question is showing — keeps the video paused. */
  paused: boolean;
  isResolved: (activityNodeId: string) => boolean;
  onReachCheckpoint: (activityNodeId: string) => void;
  /** Video ended, or the learner chose to skip the rest. */
  onComplete: () => void;
  theme: RuntimeTheme;
}

/**
 * A quest's video lesson. The learner presses play; at each checkpoint the
 * video pauses and the parent surfaces the bound question (the same submit
 * flow every other question uses). Answering resumes playback. When the video
 * ends — or is skipped — the quest proceeds to any remaining questions.
 *
 * No autoplay: lesson audio matters, and browsers block autoplay-with-sound,
 * so playback is always learner-initiated (which also satisfies reduced-motion
 * — nothing moves until they ask it to).
 */
export function VideoLesson({
  title,
  videoUrl,
  captionsUrl,
  transcript,
  checkpoints,
  paused,
  isResolved,
  onReachCheckpoint,
  onComplete,
  theme,
}: VideoLessonProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Index of the next checkpoint to consider (checkpoints are sorted).
  const cursorRef = useRef(0);
  // Set when we pause FOR a checkpoint, so we know to resume (vs a manual pause).
  const pausedForCheckpointRef = useRef(false);

  // Resume playback once the parent clears the checkpoint (paused → false).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    if (paused) {
      video.pause();
    } else if (pausedForCheckpointRef.current) {
      pausedForCheckpointRef.current = false;
      void video.play().catch(() => {
        // Autoplay after resume can be blocked; the learner can press play.
      });
    }
  }, [paused]);

  function handleTimeUpdate() {
    const video = videoRef.current;
    if (!video || pausedForCheckpointRef.current) {
      return;
    }
    const next = checkpoints[cursorRef.current];
    if (!next) {
      return;
    }
    if (video.currentTime >= next.timeSeconds) {
      cursorRef.current += 1;
      // A checkpoint already answered (duplicate binding, resume) just passes.
      if (isResolved(next.activityNodeId)) {
        return;
      }
      pausedForCheckpointRef.current = true;
      video.pause();
      onReachCheckpoint(next.activityNodeId);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-3">
      <div className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-wide opacity-70">
          Video lesson
        </p>
        <h2 className="text-lg font-semibold">{title}</h2>
      </div>

      {/* A <track> is rendered whenever captions exist; the transcript covers
          the rest. */}
      <video
        ref={videoRef}
        src={videoUrl}
        controls
        playsInline
        preload="metadata"
        onTimeUpdate={handleTimeUpdate}
        onEnded={onComplete}
        className="aspect-video w-full rounded-lg border bg-black"
      >
        {captionsUrl ? (
          <track
            kind="captions"
            src={captionsUrl}
            srcLang="en"
            label="English"
            default
          />
        ) : null}
      </video>

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs opacity-70" role="status">
          {paused
            ? "Paused — answer the question to continue."
            : checkpoints.length > 0
              ? "The video will pause to ask questions along the way."
              : "Watch the lesson, then answer the questions."}
        </p>
        <button
          type="button"
          onClick={onComplete}
          disabled={paused}
          className={`rounded-md border px-3 py-1.5 text-sm font-medium disabled:opacity-40 ${theme.accentClass}`}
          style={theme.accentStyle}
        >
          Skip to questions
        </button>
      </div>

      {transcript.trim().length > 0 ? (
        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Transcript</summary>
          <p className="mt-2 whitespace-pre-wrap opacity-90">{transcript}</p>
        </details>
      ) : null}
    </div>
  );
}
