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
import type { VideoConfig } from "@/modules/games/video";
import { updateQuestAction } from "@/modules/games/outline-actions";
import {
  VideoLessonEditor,
  type VideoDraft,
} from "@/modules/games/components/VideoLessonEditor";
import { ImagePicker } from "@/modules/media/components/ImagePicker";
import type { QuestionImage } from "@/modules/questions/content-schemas";
import { BESTIARY, BESTIARY_KEYS, type BestiaryKey } from "@/modules/runtime/bestiary";
import { BestiarySprite } from "@/modules/runtime/components/bestiary";

interface QuestSettingsDialogProps {
  gameId: string;
  quest: {
    id: string;
    title: string;
    description: string;
    xpReward: number;
    encounterConfig: EncounterConfig;
    videoConfig: VideoConfig | null;
    questionTotal: number;
  };
  /** The quest's question activities — checkpoints bind to one of these. */
  activities: { activityId: string; label: string }[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function videoConfigToDraft(config: VideoConfig | null): VideoDraft | null {
  if (!config) {
    return null;
  }
  return {
    video: { assetId: config.assetId, fileName: "" },
    captions: config.captionsAssetId
      ? { assetId: config.captionsAssetId, fileName: "" }
      : null,
    transcript: config.transcript,
    checkpoints: config.checkpoints.map((cp) => ({
      activityId: cp.activityId,
      timeSeconds: cp.timeSeconds,
    })),
  };
}

function draftToVideoConfig(draft: VideoDraft | null): VideoConfig | null {
  if (!draft) {
    return null;
  }
  return {
    assetId: draft.video.assetId,
    captionsAssetId: draft.captions?.assetId ?? null,
    transcript: draft.transcript,
    checkpoints: draft.checkpoints.map((cp) => ({
      activityId: cp.activityId,
      timeSeconds: cp.timeSeconds,
    })),
  };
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
  activities,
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
  const enemy = quest.encounterConfig.enemy;
  const [enemyName, setEnemyName] = useState(enemy?.name ?? "");
  const [bestiaryKey, setBestiaryKey] = useState<BestiaryKey | "">(
    enemy?.bestiaryKey ?? "",
  );
  const [enemyImage, setEnemyImage] = useState<QuestionImage | null>(
    enemy?.image ?? null,
  );
  const [taunt, setTaunt] = useState(enemy?.taunt ?? "");
  const [boss, setBoss] = useState(enemy?.boss ?? false);
  const [videoDraft, setVideoDraft] = useState<VideoDraft | null>(
    videoConfigToDraft(quest.videoConfig),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function buildEnemyConfig(): EncounterConfig["enemy"] {
    const name = enemyName.trim();
    const tauntText = taunt.trim();
    if (!name && !bestiaryKey && !enemyImage && !tauntText && !boss) {
      return null;
    }
    return {
      name: name || null,
      bestiaryKey: bestiaryKey || null,
      image: enemyImage,
      taunt: tauntText || null,
      boss,
    };
  }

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
          enemy: buildEnemyConfig(),
        },
        videoConfig: draftToVideoConfig(videoDraft),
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
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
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

          <fieldset className="space-y-3 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">
              Enemy{" "}
              <span className="font-normal text-muted-foreground">
                (Battle mode)
              </span>
            </legend>
            <div className="space-y-1">
              <Label htmlFor="quest-enemy-creature">Creature</Label>
              <div className="flex items-center gap-2">
                <select
                  id="quest-enemy-creature"
                  value={bestiaryKey}
                  onChange={(event) => {
                    const key = event.target.value as BestiaryKey | "";
                    setBestiaryKey(key);
                    if (key) {
                      setEnemyImage(null); // creature or custom art, not both
                    }
                  }}
                  className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm"
                >
                  <option value="">Auto (picked per quest)</option>
                  {BESTIARY_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {BESTIARY[key].label} — {BESTIARY[key].flavor}
                    </option>
                  ))}
                </select>
                {bestiaryKey ? (
                  <span className="size-16 shrink-0 rounded-md border bg-muted/40 p-1">
                    <BestiarySprite bestiaryKey={bestiaryKey} state="idle" />
                  </span>
                ) : null}
              </div>
            </div>
            <div className="space-y-1">
              <Label>Or custom art</Label>
              <ImagePicker
                value={enemyImage}
                onChange={(image) => {
                  setEnemyImage(image);
                  if (image) {
                    setBestiaryKey("");
                  }
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="quest-enemy-name">Name</Label>
              <Input
                id="quest-enemy-name"
                value={enemyName}
                maxLength={40}
                placeholder={
                  bestiaryKey ? BESTIARY[bestiaryKey].defaultName : "Auto"
                }
                onChange={(event) => setEnemyName(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="quest-enemy-taunt">Intro taunt</Label>
              <Input
                id="quest-enemy-taunt"
                value={taunt}
                maxLength={200}
                placeholder={'Optional, e.g. "None shall pass!"'}
                onChange={(event) => setTaunt(event.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={boss}
                onChange={(event) => setBoss(event.target.checked)}
                className="size-4 accent-primary"
              />
              Boss battle — plays an intro cinematic when one exists for this
              creature
            </label>
            <p className="text-xs text-muted-foreground">
              Shown only when Battle mode is on (Customize panel). Cosmetic —
              never affects grading. Republish to apply.
            </p>
          </fieldset>

          <VideoLessonEditor
            value={videoDraft}
            onChange={setVideoDraft}
            activities={activities}
          />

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
