"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
import { Textarea } from "@/components/ui/textarea";
import type { EncounterConfig } from "@/modules/games/encounter";
import { updateQuestAction } from "@/modules/games/outline-actions";

interface QuestSettingsDialogProps {
  gameId: string;
  quest: {
    id: string;
    title: string;
    description: string;
    xpReward: number;
    encounterConfig: EncounterConfig;
    questionTotal: number;
  };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function parseOptionalInt(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
}

export function QuestSettingsDialog({
  gameId,
  quest,
  open,
  onOpenChange,
}: QuestSettingsDialogProps) {
  const router = useRouter();
  const [title, setTitle] = useState(quest.title);
  const [description, setDescription] = useState(quest.description);
  const [xpReward, setXpReward] = useState(String(quest.xpReward));
  const [questionCount, setQuestionCount] = useState(
    quest.encounterConfig.questionCount?.toString() ?? "",
  );
  const [requiredCorrect, setRequiredCorrect] = useState(
    quest.encounterConfig.requiredCorrect?.toString() ?? "",
  );
  const [maxAttempts, setMaxAttempts] = useState(
    String(quest.encounterConfig.maxAttempts ?? 1),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const result = await updateQuestAction({
        gameId,
        questId: quest.id,
        title,
        description,
        xpReward: Number(xpReward) || 0,
        encounterConfig: {
          questionCount: parseOptionalInt(questionCount),
          requiredCorrect: parseOptionalInt(requiredCorrect),
          maxAttempts: parseOptionalInt(maxAttempts) ?? 1,
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Quest updated");
      onOpenChange(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Quest settings</DialogTitle>
          <DialogDescription>
            Story text, rewards, and how the encounter plays.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1">
            <Label htmlFor="quest-title">Title</Label>
            <Input
              id="quest-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="quest-description">
              Description{" "}
              <span className="font-normal text-muted-foreground">
                (shown on the quest map)
              </span>
            </Label>
            <Textarea
              id="quest-description"
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="quest-xp">XP reward for clearing the quest</Label>
            <Input
              id="quest-xp"
              type="number"
              min={0}
              max={10000}
              value={xpReward}
              onChange={(event) => setXpReward(event.target.value)}
            />
          </div>

          <fieldset className="space-y-3 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">Encounter</legend>
            <div className="space-y-1">
              <Label htmlFor="quest-question-count">
                Questions asked per learner
              </Label>
              <Input
                id="quest-question-count"
                inputMode="numeric"
                placeholder={`All (${quest.questionTotal})`}
                value={questionCount}
                onChange={(event) => setQuestionCount(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Leave empty to ask every question. A number picks a random
                subset per learner from this quest&apos;s pool.
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="quest-max-attempts">Attempts per question</Label>
              <Input
                id="quest-max-attempts"
                inputMode="numeric"
                value={maxAttempts}
                onChange={(event) => setMaxAttempts(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                More than 1 lets learners retry wrong answers. Only the first
                attempt scores points; the correct answer stays hidden while
                retries remain.
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="quest-required-correct">
                Correct answers to clear early
              </Label>
              <Input
                id="quest-required-correct"
                inputMode="numeric"
                placeholder="Off"
                value={requiredCorrect}
                onChange={(event) => setRequiredCorrect(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Once reached, the quest completes without asking the remaining
                questions. Answering everything always clears the quest — this
                never blocks a learner.
              </p>
            </div>
          </fieldset>

          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save quest"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
