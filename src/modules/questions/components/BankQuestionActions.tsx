"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  archiveQuestionAction,
  duplicateQuestionAction,
  restoreQuestionAction,
} from "@/modules/questions/actions";
import {
  QuestionEditorDialog,
  type EditorQuestion,
} from "@/modules/questions/components/QuestionEditorDialog";

interface BankQuestionActionsProps {
  bankId: string;
  question: EditorQuestion;
  archived: boolean;
}

export function BankQuestionActions({
  bankId,
  question,
  archived,
}: BankQuestionActionsProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);

  async function run(
    action: () => Promise<{ ok: boolean } & Record<string, unknown>>,
    successMessage: string,
  ) {
    const result = await action();
    if (!result.ok) {
      toast.error((result as { error?: string }).error ?? "Something went wrong");
      return;
    }
    toast.success(successMessage);
    router.refresh();
  }

  return (
    <div className="flex shrink-0 gap-2">
      {archived ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            run(
              () => restoreQuestionAction({ questionId: question.id }),
              "Question restored",
            )
          }
        >
          Restore
        </Button>
      ) : (
        <>
          <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
            Edit
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              run(
                () => duplicateQuestionAction({ questionId: question.id }),
                "Question duplicated",
              )
            }
          >
            Duplicate
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              if (
                window.confirm(
                  "Archive this question? It is removed from all draft games; published versions keep their copy.",
                )
              ) {
                void run(
                  () => archiveQuestionAction({ questionId: question.id }),
                  "Question archived",
                );
              }
            }}
          >
            Archive
          </Button>
        </>
      )}

      {editOpen ? (
        <QuestionEditorDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          target={{ bankId }}
          question={question}
          onSaved={() => {
            setEditOpen(false);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
