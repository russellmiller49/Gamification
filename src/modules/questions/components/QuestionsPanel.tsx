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
import { detachQuestionAction } from "@/modules/questions/actions";
import {
  QuestionEditorDialog,
  type EditorQuestion,
} from "@/modules/questions/components/QuestionEditorDialog";
import { QUESTION_TYPE_LABELS } from "@/modules/questions/content-schemas";

interface QuestionsPanelProps {
  gameId: string;
  questions: EditorQuestion[];
  /** Rendered inside the header actions area (e.g. the from-bank picker). */
  extraActions?: React.ReactNode;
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
  }
}

export function QuestionsPanel({
  gameId,
  questions,
  extraActions,
}: QuestionsPanelProps) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<EditorQuestion | null>(null);

  function openCreate() {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(question: EditorQuestion) {
    setEditing(question);
    setDialogOpen(true);
  }

  async function handleRemove(question: EditorQuestion) {
    const confirmed = window.confirm(
      "Remove this question from the game? It stays in your question bank, and published versions keep their copy.",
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

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle>Questions</CardTitle>
          <CardDescription>
            Learners meet these in order. Seven question types are available;
            questions also live in your bank for reuse across games.
          </CardDescription>
        </div>
        <div className="flex shrink-0 gap-2">
          {extraActions}
          <Button onClick={openCreate}>Add question</Button>
        </div>
      </CardHeader>
      <CardContent>
        {questions.length === 0 ? (
          <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            No questions yet. Add at least one before publishing.
          </p>
        ) : (
          <ol className="space-y-3">
            {questions.map((question, index) => (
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
                    {answerSummary(question)}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Badge>{QUESTION_TYPE_LABELS[question.type]}</Badge>
                    <Badge variant="secondary">{question.points} pts</Badge>
                    <Badge variant="outline">
                      Difficulty {question.difficulty}/5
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
                    onClick={() => handleRemove(question)}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>

      {dialogOpen ? (
        <QuestionEditorDialog
          key={editing?.id ?? "new"}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          target={{ gameId }}
          question={editing}
          onSaved={() => {
            setDialogOpen(false);
            router.refresh();
          }}
        />
      ) : null}
    </Card>
  );
}
