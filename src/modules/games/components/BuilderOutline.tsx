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
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EncounterConfig } from "@/modules/games/encounter";
import type { VideoConfig } from "@/modules/games/video";
import {
  createChapterAction,
  createQuestAction,
  deleteChapterAction,
  reorderChaptersAction,
  reorderQuestsAction,
  updateChapterAction,
} from "@/modules/games/outline-actions";
import type { EditorQuestion } from "@/modules/questions/components/QuestionEditorDialog";
import { QuestionsPanel } from "@/modules/questions/components/QuestionsPanel";

export interface OutlineQuestData {
  id: string;
  chapterId: string;
  title: string;
  description: string;
  xpReward: number;
  encounterConfig: EncounterConfig;
  videoConfig: VideoConfig | null;
  questions: { activityId: string; question: EditorQuestion }[];
}

export interface OutlineChapterData {
  id: string;
  title: string;
  description: string;
  quests: OutlineQuestData[];
}

interface BuilderWorkspaceProps {
  gameId: string;
  chapters: OutlineChapterData[];
}

export function BuilderWorkspace({ gameId, chapters }: BuilderWorkspaceProps) {
  const router = useRouter();
  const allQuests = chapters.flatMap((chapter) =>
    chapter.quests.map((quest) => ({
      id: quest.id,
      title: quest.title,
      chapterTitle: chapter.title,
    })),
  );
  const firstQuestId = chapters[0]?.quests[0]?.id ?? null;
  const [selectedQuestId, setSelectedQuestId] = useState<string | null>(
    firstQuestId,
  );

  const selectedQuest =
    chapters
      .flatMap((chapter) => chapter.quests)
      .find((quest) => quest.id === selectedQuestId) ??
    chapters[0]?.quests[0] ??
    null;

  async function runAction<T>(
    action: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>,
  ): Promise<boolean> {
    const result = await action();
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    router.refresh();
    return true;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <Card className="h-fit">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Outline</CardTitle>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              runAction(() =>
                createChapterAction({
                  gameId,
                  title: `Chapter ${chapters.length + 1}`,
                }),
              )
            }
          >
            + Chapter
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <SortableList
            ids={chapters.map((chapter) => chapter.id)}
            onReorder={(orderedIds) =>
              runAction(() => reorderChaptersAction({ gameId, orderedIds }))
            }
          >
            {chapters.map((chapter) => (
              <SortableItem key={chapter.id} id={chapter.id} className="mb-3">
                {(handle) => (
                  <ChapterBlock
                    gameId={gameId}
                    chapter={chapter}
                    handle={handle}
                    canDelete={chapters.length > 1}
                    selectedQuestId={selectedQuest?.id ?? null}
                    onSelectQuest={setSelectedQuestId}
                    runAction={runAction}
                  />
                )}
              </SortableItem>
            ))}
          </SortableList>
        </CardContent>
      </Card>

      {selectedQuest ? (
        <QuestionsPanel
          key={selectedQuest.id}
          gameId={gameId}
          quest={{
            id: selectedQuest.id,
            title: selectedQuest.title,
            description: selectedQuest.description,
            xpReward: selectedQuest.xpReward,
            encounterConfig: selectedQuest.encounterConfig,
            videoConfig: selectedQuest.videoConfig,
          }}
          entries={selectedQuest.questions}
          allQuests={allQuests}
        />
      ) : (
        <Card className="flex items-center justify-center p-12 text-sm text-muted-foreground">
          Add a chapter and a quest to start placing questions.
        </Card>
      )}
    </div>
  );
}

function ChapterBlock({
  gameId,
  chapter,
  handle,
  canDelete,
  selectedQuestId,
  onSelectQuest,
  runAction,
}: {
  gameId: string;
  chapter: OutlineChapterData;
  handle: Parameters<
    React.ComponentProps<typeof SortableItem>["children"]
  >[0];
  canDelete: boolean;
  selectedQuestId: string | null;
  onSelectQuest: (questId: string) => void;
  runAction: <T>(
    action: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>,
  ) => Promise<boolean>;
}) {
  const [editOpen, setEditOpen] = useState(false);

  return (
    <div className="rounded-lg border">
      <div className="flex items-center gap-1 border-b bg-muted/40 px-2 py-1.5">
        <DragHandle handle={handle} label={`Reorder chapter ${chapter.title}`} />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">
          {chapter.title}
        </span>
        <Button
          variant="ghost"
          size="xs"
          aria-label={`Edit chapter ${chapter.title}`}
          onClick={() => setEditOpen(true)}
        >
          Edit
        </Button>
        <Button
          variant="ghost"
          size="xs"
          disabled={!canDelete}
          aria-label={`Delete chapter ${chapter.title}`}
          onClick={() => {
            if (
              window.confirm(
                `Delete "${chapter.title}" and its quests? Questions stay in your bank.`,
              )
            ) {
              void runAction(() =>
                deleteChapterAction({ gameId, chapterId: chapter.id }),
              );
            }
          }}
        >
          ✕
        </Button>
      </div>

      <div className="space-y-1 p-2">
        <SortableList
          ids={chapter.quests.map((quest) => quest.id)}
          onReorder={(orderedIds) =>
            runAction(() =>
              reorderQuestsAction({
                gameId,
                chapterId: chapter.id,
                orderedIds,
              }),
            )
          }
        >
          {chapter.quests.map((quest) => (
            <SortableItem key={quest.id} id={quest.id} className="mb-1">
              {(questHandle) => (
                <div
                  className={`flex items-center gap-1 rounded-md px-1 py-1 ${
                    quest.id === selectedQuestId
                      ? "bg-primary/10 ring-1 ring-primary/40"
                      : "hover:bg-muted"
                  }`}
                >
                  <DragHandle
                    handle={questHandle}
                    label={`Reorder quest ${quest.title}`}
                  />
                  <button
                    type="button"
                    onClick={() => onSelectQuest(quest.id)}
                    className="min-w-0 flex-1 truncate rounded px-1 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring"
                    aria-current={quest.id === selectedQuestId}
                  >
                    {quest.title}
                  </button>
                  <Badge variant="outline">{quest.questions.length}</Badge>
                </div>
              )}
            </SortableItem>
          ))}
        </SortableList>
        <Button
          variant="ghost"
          size="xs"
          className="w-full justify-start text-muted-foreground"
          onClick={() =>
            runAction(() =>
              createQuestAction({
                gameId,
                chapterId: chapter.id,
                title: `Quest ${chapter.quests.length + 1}`,
              }),
            )
          }
        >
          + Quest
        </Button>
      </div>

      <ChapterEditDialog
        gameId={gameId}
        chapter={chapter}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
    </div>
  );
}

function ChapterEditDialog({
  gameId,
  chapter,
  open,
  onOpenChange,
}: {
  gameId: string;
  chapter: OutlineChapterData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(chapter.title);
  const [description, setDescription] = useState(chapter.description);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const result = await updateChapterAction({
        gameId,
        chapterId: chapter.id,
        title,
        description,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Chapter updated");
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
          <DialogTitle>Edit chapter</DialogTitle>
          <DialogDescription>
            The chapter groups quests on the learner&apos;s map.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1">
            <Label htmlFor="chapter-title">Title</Label>
            <Input
              id="chapter-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="chapter-description">Description</Label>
            <Input
              id="chapter-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save chapter"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
