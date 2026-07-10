"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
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
import { deleteQuestionAction } from "@/modules/questions/actions";
import {
  McqQuestionForm,
  type BuilderQuestion,
} from "@/modules/questions/components/McqQuestionForm";

interface QuestionsPanelProps {
  gameId: string;
  questions: BuilderQuestion[];
}

export function QuestionsPanel({ gameId, questions }: QuestionsPanelProps) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<BuilderQuestion | null>(null);

  function openCreate() {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(question: BuilderQuestion) {
    setEditing(question);
    setDialogOpen(true);
  }

  async function handleDelete(question: BuilderQuestion) {
    const confirmed = window.confirm(
      "Remove this question from the game? Published versions keep their copy.",
    );
    if (!confirmed) {
      return;
    }
    const result = await deleteQuestionAction({
      gameId,
      questionId: question.id,
    });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Question removed");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle>Questions</CardTitle>
          <CardDescription>
            Learners meet these in order. Multiple-choice for now — more types
            arrive with the full question editor.
          </CardDescription>
        </div>
        <Button onClick={openCreate}>Add question</Button>
      </CardHeader>
      <CardContent>
        {questions.length === 0 ? (
          <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            No questions yet. Add at least one before publishing.
          </p>
        ) : (
          <ol className="space-y-3">
            {questions.map((question, index) => {
              const correct = question.options.find(
                (option) => option.id === question.correctOptionId,
              );
              return (
                <li
                  key={question.id}
                  className="flex flex-col gap-2 rounded-lg border p-4 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium">
                      <span className="mr-2 text-muted-foreground">
                        {index + 1}.
                      </span>
                      {question.stem}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      Correct: {correct?.text ?? "—"}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Badge variant="secondary">
                        {question.points} pts
                      </Badge>
                      <Badge variant="outline">
                        Difficulty {question.difficulty}/5
                      </Badge>
                      <Badge variant="outline">
                        {question.options.length} options
                      </Badge>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEdit(question)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => handleDelete(question)}
                    >
                      Delete
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit question" : "Add a question"}
            </DialogTitle>
            <DialogDescription>
              {editing
                ? "Changes apply to the draft; republish to update the live game."
                : "Single-answer multiple choice."}
            </DialogDescription>
          </DialogHeader>
          <McqQuestionForm
            key={editing?.id ?? "new"}
            gameId={gameId}
            {...(editing ? { question: editing } : {})}
            onSaved={() => {
              setDialogOpen(false);
              router.refresh();
            }}
          />
        </DialogContent>
      </Dialog>
    </Card>
  );
}
