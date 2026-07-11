"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  DragHandle,
  SortableItem,
  SortableList,
} from "@/components/sortable-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { EncounterConfig } from "@/modules/games/encounter";
import type { VideoConfig } from "@/modules/games/video";
import {
  deleteQuestAction,
  moveActivityAction,
  reorderActivitiesAction,
} from "@/modules/games/outline-actions";
import { QuestSettingsDialog } from "@/modules/games/components/QuestSettingsDialog";
import { detachQuestionAction } from "@/modules/questions/actions";
import { AddFromBankDialog } from "@/modules/questions/components/AddFromBankDialog";
import {
  QuestionEditorDialog,
  type EditorQuestion,
} from "@/modules/questions/components/QuestionEditorDialog";
import { QUESTION_TYPE_LABELS } from "@/modules/questions/content-schemas";

interface QuestionsPanelProps {
  gameId: string;
  quest: {
    id: string;
    title: string;
    description: string;
    xpReward: number;
    encounterConfig: EncounterConfig;
    videoConfig: VideoConfig | null;
  };
  entries: { activityId: string; question: EditorQuestion }[];
  allQuests: { id: string; title: string; chapterTitle: string }[];
}

/** A short, single-line label for a question (checkpoint binding menus). */
function questionLabel(question: EditorQuestion): string {
  const text = question.stem.replace(/\s+/g, " ").trim();
  if (text.length === 0) {
    return "(untitled question)";
  }
  return text.length > 60 ? `${text.slice(0, 60)}…` : text;
}

function answerSummary(question: EditorQuestion): string {
  const content = question.content;
  switch (content.kind) {
    case "MCQ_SINGLE": {
      const correct = content.options.find(
        (option) => option.id === content.correctOptionId,
      );
      return `Correct: ${correct?.text ?? "—"}`;
    }
    case "MCQ_MULTI":
      return `${content.correctOptionIds.length} of ${content.options.length} options correct`;
    case "TRUE_FALSE":
      return `Correct: ${content.correctValue ? content.trueLabel : content.falseLabel}`;
    case "NUMERIC":
      return `Correct: ${content.correctValue}${content.unitLabel ? ` ${content.unitLabel}` : ""}${
        content.tolerance > 0
          ? ` ± ${content.tolerance}${content.toleranceType === "percent" ? "%" : ""}`
          : ""
      }`;
    case "SHORT_TEXT":
      return `Accepted: ${content.acceptedAnswers.slice(0, 3).join(", ")}${
        content.acceptedAnswers.length > 3 ? "…" : ""
      }`;
    case "ORDERING":
      return `${content.items.length} items to order`;
    case "MATCHING":
      return `${content.pairs.length} pairs to match`;
    case "HOTSPOT":
      return `${content.regions.filter((r) => r.correct).length} of ${content.regions.length} regions correct`;
    case "LABELING":
      return `${content.pins.length} pins to label`;
  }
}

export function QuestionsPanel({
  gameId,
  quest,
  entries,
  allQuests,
}: QuestionsPanelProps) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<EditorQuestion | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const otherQuests = allQuests.filter((q) => q.id !== quest.id);
  const encounterBits: string[] = [];
  if (quest.encounterConfig.questionCount !== null) {
    encounterBits.push(`asks ${quest.encounterConfig.questionCount} random`);
  }
  if (quest.encounterConfig.requiredCorrect !== null) {
    encounterBits.push(
      `clears at ${quest.encounterConfig.requiredCorrect} correct`,
    );
  }

  function openCreate() {
    setEditing(null);
    setDialogOpen(true);
  }

  async function handleRemove(question: EditorQuestion) {
    const confirmed = window.confirm(
      "Remove this question from the game? It stays in your question bank.",
    );
    if (!confirmed) {
      return;
    }
    const result = await detachQuestionAction({
      gameId,
      questionId: question.id,
    });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Question removed from the game");
    router.refresh();
  }

  async function handleMove(activityId: string, targetQuestId: string) {
    const result = await moveActivityAction({
      gameId,
      activityId,
      targetQuestId,
    });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Question moved");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="min-w-0">
          <CardTitle>{quest.title}</CardTitle>
          <CardDescription>
            {entries.length} {entries.length === 1 ? "question" : "questions"} ·{" "}
            {quest.xpReward} XP
            {encounterBits.length > 0 ? ` · ${encounterBits.join(" · ")}` : ""}
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSettingsOpen(true)}
          >
            Quest settings
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (
                window.confirm(
                  `Delete quest "${quest.title}"? Its questions stay in your bank.`,
                )
              ) {
                void deleteQuestAction({ gameId, questId: quest.id }).then(
                  (result) => {
                    if (!result.ok) {
                      toast.error(result.error);
                      return;
                    }
                    toast.success("Quest deleted");
                    router.refresh();
                  },
                );
              }
            }}
          >
            Delete quest
          </Button>
          <AddFromBankDialog gameId={gameId} questId={quest.id} />
          <Button size="sm" onClick={openCreate}>
            Add question
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            No questions in this quest yet.
          </p>
        ) : (
          <SortableList
            ids={entries.map((entry) => entry.activityId)}
            onReorder={(orderedActivityIds) =>
              void reorderActivitiesAction({
                gameId,
                questId: quest.id,
                orderedActivityIds,
              }).then((result) => {
                if (!result.ok) {
                  toast.error(result.error);
                  return;
                }
                router.refresh();
              })
            }
          >
            <ol className="space-y-3">
              {entries.map((entry, index) => (
                <SortableItem
                  key={entry.activityId}
                  id={entry.activityId}
                  className="list-none"
                >
                  {(handle) => (
                    <li className="space-y-2 rounded-lg border p-4">
                      <div className="flex min-w-0 items-start gap-2">
                        <DragHandle
                          handle={handle}
                          label={`Reorder question ${index + 1}`}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="font-medium">
                            <span className="mr-2 text-muted-foreground">
                              {index + 1}.
                            </span>
                            {entry.question.stem}
                          </p>
                          <p className="truncate text-sm text-muted-foreground">
                            {answerSummary(entry.question)}
                          </p>
                          <div className="flex flex-wrap gap-2 pt-1">
                            <Badge>
                              {QUESTION_TYPE_LABELS[entry.question.type]}
                            </Badge>
                            <Badge variant="secondary">
                              {entry.question.points} pts
                            </Badge>
                            <Badge variant="outline">
                              Difficulty {entry.question.difficulty}/5
                            </Badge>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pl-8">
                        {otherQuests.length > 0 ? (
                          <select
                            aria-label={`Move question ${index + 1} to another quest`}
                            value=""
                            onChange={(event) => {
                              if (event.target.value) {
                                void handleMove(
                                  entry.activityId,
                                  event.target.value,
                                );
                              }
                            }}
                            className="h-8 rounded-md border bg-background px-2 text-sm"
                          >
                            <option value="">Move to…</option>
                            {otherQuests.map((other) => (
                              <option key={other.id} value={other.id}>
                                {other.chapterTitle} / {other.title}
                              </option>
                            ))}
                          </select>
                        ) : null}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditing(entry.question);
                            setDialogOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => handleRemove(entry.question)}
                        >
                          Remove
                        </Button>
                      </div>
                    </li>
                  )}
                </SortableItem>
              ))}
            </ol>
          </SortableList>
        )}
      </CardContent>

      {dialogOpen ? (
        <QuestionEditorDialog
          key={editing?.id ?? "new"}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          target={{ gameId, questId: quest.id }}
          question={editing}
          onSaved={() => {
            setDialogOpen(false);
            router.refresh();
          }}
        />
      ) : null}

      {settingsOpen ? (
        <QuestSettingsDialog
          gameId={gameId}
          quest={{
            id: quest.id,
            title: quest.title,
            description: quest.description,
            xpReward: quest.xpReward,
            encounterConfig: quest.encounterConfig,
            videoConfig: quest.videoConfig,
            questionTotal: entries.length,
          }}
          activities={entries.map((entry, index) => ({
            activityId: entry.activityId,
            label: `${index + 1}. ${questionLabel(entry.question)}`,
          }))}
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
        />
      ) : null}
    </Card>
  );
}
