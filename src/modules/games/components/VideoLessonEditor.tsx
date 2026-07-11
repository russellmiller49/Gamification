"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MediaPicker, type MediaSelection } from "@/modules/media/components/MediaPicker";

/** Local editable shape for a quest's video lesson (draft state). */
export interface VideoDraft {
  video: MediaSelection;
  captions: MediaSelection | null;
  transcript: string;
  checkpoints: { activityId: string; timeSeconds: number }[];
}

interface VideoLessonEditorProps {
  value: VideoDraft | null;
  onChange: (value: VideoDraft | null) => void;
  /** The quest's question activities — checkpoints bind to one of these. */
  activities: { activityId: string; label: string }[];
}

function labelFor(
  activities: { activityId: string; label: string }[],
  activityId: string,
): string {
  return (
    activities.find((a) => a.activityId === activityId)?.label ??
    "(removed question)"
  );
}

/**
 * Author a per-quest video lesson: pick the video + captions, add a
 * transcript, and drop checkpoints that pause the video to surface one of the
 * quest's own questions. Because a checkpoint just references an existing
 * question activity, nothing about grading or quest completion changes — the
 * video only controls WHEN a question appears.
 */
export function VideoLessonEditor({
  value,
  onChange,
  activities,
}: VideoLessonEditorProps) {
  function setVideo(selection: MediaSelection | null) {
    if (!selection) {
      onChange(null); // removing the video removes the whole lesson
      return;
    }
    if (value) {
      onChange({ ...value, video: selection });
    } else {
      onChange({
        video: selection,
        captions: null,
        transcript: "",
        checkpoints: [],
      });
    }
  }

  function addCheckpoint() {
    if (!value || activities.length === 0) {
      return;
    }
    onChange({
      ...value,
      checkpoints: [
        ...value.checkpoints,
        { activityId: activities[0]!.activityId, timeSeconds: 0 },
      ],
    });
  }

  function updateCheckpoint(
    index: number,
    patch: Partial<{ activityId: string; timeSeconds: number }>,
  ) {
    if (!value) {
      return;
    }
    onChange({
      ...value,
      checkpoints: value.checkpoints.map((cp, i) =>
        i === index ? { ...cp, ...patch } : cp,
      ),
    });
  }

  function removeCheckpoint(index: number) {
    if (!value) {
      return;
    }
    onChange({
      ...value,
      checkpoints: value.checkpoints.filter((_, i) => i !== index),
    });
  }

  return (
    <fieldset className="space-y-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">
        Video lesson{" "}
        <span className="font-normal text-muted-foreground">(optional)</span>
      </legend>
      <p className="text-xs text-muted-foreground">
        Learners watch the video first. At each checkpoint the video pauses to
        ask one of this quest&apos;s questions, then resumes. Republish to apply.
      </p>

      <MediaPicker
        kind="VIDEO"
        label="Lesson video"
        value={value?.video ?? null}
        onChange={setVideo}
      />

      {value ? (
        <>
          <MediaPicker
            kind="CAPTIONS"
            label="Captions (WebVTT)"
            value={value.captions}
            onChange={(captions) => onChange({ ...value, captions })}
          />

          <div className="space-y-1">
            <Label htmlFor="video-transcript">Transcript</Label>
            <Textarea
              id="video-transcript"
              rows={3}
              value={value.transcript}
              placeholder="Full text of the narration (for accessibility)."
              onChange={(event) =>
                onChange({ ...value, transcript: event.target.value })
              }
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm">Checkpoints</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={activities.length === 0}
                onClick={addCheckpoint}
              >
                Add checkpoint
              </Button>
            </div>
            {activities.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Add questions to this quest first — checkpoints surface one of
                them at a chosen time.
              </p>
            ) : value.checkpoints.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No checkpoints — the video plays straight through and every
                question is asked after it ends.
              </p>
            ) : (
              <ul className="space-y-2">
                {value.checkpoints.map((cp, index) => (
                  <li
                    key={index}
                    className="flex flex-wrap items-end gap-2 rounded-md border p-2"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <Label
                        htmlFor={`checkpoint-activity-${index}`}
                        className="text-xs"
                      >
                        Ask
                      </Label>
                      <select
                        id={`checkpoint-activity-${index}`}
                        value={cp.activityId}
                        onChange={(event) =>
                          updateCheckpoint(index, {
                            activityId: event.target.value,
                          })
                        }
                        className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                      >
                        {activities.some(
                          (a) => a.activityId === cp.activityId,
                        ) ? null : (
                          <option value={cp.activityId}>
                            {labelFor(activities, cp.activityId)}
                          </option>
                        )}
                        {activities.map((a) => (
                          <option key={a.activityId} value={a.activityId}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="w-24 space-y-1">
                      <Label
                        htmlFor={`checkpoint-time-${index}`}
                        className="text-xs"
                      >
                        At (sec)
                      </Label>
                      <Input
                        id={`checkpoint-time-${index}`}
                        type="number"
                        min={0}
                        step={1}
                        value={cp.timeSeconds}
                        onChange={(event) =>
                          updateCheckpoint(index, {
                            timeSeconds: Math.max(
                              0,
                              Number(event.target.value) || 0,
                            ),
                          })
                        }
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeCheckpoint(index)}
                    >
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </fieldset>
  );
}
