"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ImagePicker } from "@/modules/media/components/ImagePicker";
import {
  MediaPicker,
  type MediaSelection,
} from "@/modules/media/components/MediaPicker";
import {
  createQuestionAction,
  updateQuestionAction,
} from "@/modules/questions/actions";
import {
  draftFromContent,
  draftToAuthorPayload,
  emptyDraft,
  type EditorDraft,
} from "@/modules/questions/drafts";
import {
  HotspotEditor,
  LabelingEditor,
  MatchingEditor,
  McqMultiEditor,
  McqSingleEditor,
  NumericEditor,
  OrderingEditor,
  ShortTextEditor,
  TrueFalseEditor,
} from "@/modules/questions/components/editor/TypeEditors";
import {
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  type QuestionAudio,
  type QuestionContent,
  type QuestionImage,
  type QuestionTypeKey,
} from "@/modules/questions/content-schemas";
import { questionCoreSchema } from "@/modules/questions/schemas";

/** Full editable question data, parsed server-side (creator-only surface). */
export interface EditorQuestion {
  id: string;
  type: QuestionTypeKey;
  stem: string;
  explanation: string | null;
  hint: string | null;
  difficulty: number;
  points: number;
  tags: string[];
  image: QuestionImage | null;
  audio: QuestionAudio | null;
  content: QuestionContent;
}

const DIFFICULTY_LABELS: Record<number, string> = {
  1: "1 — Intro",
  2: "2 — Easy",
  3: "3 — Medium",
  4: "4 — Hard",
  5: "5 — Expert",
};

interface QuestionEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where a NEW question goes: attach to a game (optionally a specific
   * quest) or file into a bank. */
  target: { gameId: string; questId?: string } | { bankId: string };
  question?: EditorQuestion | null;
  onSaved: () => void;
}

function TypeEditorBody({
  draft,
  onChange,
  imageUrl,
}: {
  draft: EditorDraft;
  onChange: (draft: EditorDraft) => void;
  /** Preview URL of the attached question image (hotspot/labeling need it). */
  imageUrl: string | null;
}) {
  switch (draft.kind) {
    case "MCQ_SINGLE":
      return <McqSingleEditor draft={draft} onChange={onChange} />;
    case "MCQ_MULTI":
      return <McqMultiEditor draft={draft} onChange={onChange} />;
    case "TRUE_FALSE":
      return <TrueFalseEditor draft={draft} onChange={onChange} />;
    case "NUMERIC":
      return <NumericEditor draft={draft} onChange={onChange} />;
    case "SHORT_TEXT":
      return <ShortTextEditor draft={draft} onChange={onChange} />;
    case "ORDERING":
      return <OrderingEditor draft={draft} onChange={onChange} />;
    case "MATCHING":
      return <MatchingEditor draft={draft} onChange={onChange} />;
    case "HOTSPOT":
      return (
        <HotspotEditor draft={draft} onChange={onChange} imageUrl={imageUrl} />
      );
    case "LABELING":
      return (
        <LabelingEditor draft={draft} onChange={onChange} imageUrl={imageUrl} />
      );
  }
}

export function QuestionEditorDialog({
  open,
  onOpenChange,
  target,
  question,
  onSaved,
}: QuestionEditorDialogProps) {
  const editing = Boolean(question);
  const [kind, setKind] = useState<QuestionTypeKey>(
    question?.type ?? "MCQ_SINGLE",
  );
  const [draft, setDraft] = useState<EditorDraft>(
    question ? draftFromContent(question.content) : emptyDraft("MCQ_SINGLE"),
  );
  const [stem, setStem] = useState(question?.stem ?? "");
  const [explanation, setExplanation] = useState(question?.explanation ?? "");
  const [hint, setHint] = useState(question?.hint ?? "");
  const [difficulty, setDifficulty] = useState(question?.difficulty ?? 2);
  const [points, setPoints] = useState(question?.points ?? 10);
  const [image, setImage] = useState<QuestionImage | null>(
    question?.image ?? null,
  );
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [audioAsset, setAudioAsset] = useState<MediaSelection | null>(
    question?.audio ? { assetId: question.audio.assetId, fileName: "audio" } : null,
  );
  const [audioTranscript, setAudioTranscript] = useState(
    question?.audio?.transcript ?? "",
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  function switchKind(next: QuestionTypeKey) {
    setKind(next);
    setDraft(emptyDraft(next));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrors([]);

    const core = {
      stem,
      explanation,
      hint,
      difficulty,
      points,
      tags: question?.tags ?? [],
      image,
      audio: audioAsset
        ? { assetId: audioAsset.assetId, transcript: audioTranscript }
        : null,
      typePayload: draftToAuthorPayload(draft),
    };
    const parsed = questionCoreSchema.safeParse(core);
    if (!parsed.success) {
      setErrors([...new Set(parsed.error.issues.map((i) => i.message))]);
      return;
    }

    setSaving(true);
    try {
      const result = question
        ? await updateQuestionAction({ ...core, questionId: question.id })
        : await createQuestionAction({ ...core, ...target });
      if (!result.ok) {
        setErrors([result.error]);
        return;
      }
      toast.success(question ? "Question updated" : "Question added");
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {editing ? "Edit question" : "Add a question"}
          </DialogTitle>
          <DialogDescription>
            {editing
              ? "Changes apply to the draft; republish to update live games."
              : "Markdown and LaTeX ($…$) are supported in the question text and explanation."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1">
            <Label htmlFor="question-type">Question type</Label>
            <Select
              value={kind}
              onValueChange={(value) => switchKind(value as QuestionTypeKey)}
              disabled={editing}
            >
              <SelectTrigger id="question-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {QUESTION_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {QUESTION_TYPE_LABELS[type]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {editing ? (
              <p className="text-xs text-muted-foreground">
                The type is fixed after creation so past responses stay
                meaningful. Duplicate the question to change its type.
              </p>
            ) : null}
          </div>

          <div className="space-y-1">
            <Label htmlFor="question-stem">Question</Label>
            <Textarea
              id="question-stem"
              rows={3}
              value={stem}
              placeholder="e.g. What is the diffusion capacity of $CO_2$ relative to $O_2$?"
              onChange={(event) => setStem(event.target.value)}
            />
          </div>

          <TypeEditorBody
            draft={draft}
            onChange={setDraft}
            imageUrl={imagePreviewUrl}
          />

          <ImagePicker
            value={image}
            onChange={setImage}
            onPreviewUrl={setImagePreviewUrl}
          />

          <MediaPicker
            kind="AUDIO"
            label="Audio"
            value={audioAsset}
            onChange={setAudioAsset}
          />
          {audioAsset ? (
            <div className="space-y-1">
              <Label htmlFor="audio-transcript">
                Audio transcript (required)
              </Label>
              <Textarea
                id="audio-transcript"
                rows={3}
                value={audioTranscript}
                placeholder="Write out what the audio says, for learners who can't hear it"
                onChange={(event) => setAudioTranscript(event.target.value)}
              />
            </div>
          ) : null}

          <div className="space-y-1">
            <Label htmlFor="question-explanation">
              Explanation{" "}
              <span className="font-normal text-muted-foreground">
                (shown after answering)
              </span>
            </Label>
            <Textarea
              id="question-explanation"
              rows={2}
              value={explanation}
              onChange={(event) => setExplanation(event.target.value)}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="question-hint">
              Hint{" "}
              <span className="font-normal text-muted-foreground">
                (learners can reveal it before answering)
              </span>
            </Label>
            <Textarea
              id="question-hint"
              rows={2}
              value={hint}
              onChange={(event) => setHint(event.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="question-difficulty">Difficulty</Label>
              <Select
                value={String(difficulty)}
                onValueChange={(value) => setDifficulty(Number(value))}
              >
                <SelectTrigger id="question-difficulty" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4, 5].map((level) => (
                    <SelectItem key={level} value={String(level)}>
                      {DIFFICULTY_LABELS[level]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="question-points">Points</Label>
              <Input
                id="question-points"
                type="number"
                min={1}
                max={1000}
                value={points}
                onChange={(event) =>
                  setPoints(event.target.valueAsNumber || 0)
                }
              />
            </div>
          </div>

          {errors.length > 0 ? (
            <div
              role="alert"
              className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-3"
            >
              <ul className="list-inside list-disc space-y-1 text-sm text-destructive">
                {errors.map((error, index) => (
                  <li key={index}>{error}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving
                ? "Saving…"
                : editing
                  ? "Save question"
                  : "Add question"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
