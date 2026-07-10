"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { attachQuestionAction } from "@/modules/questions/actions";
import {
  listAttachableQuestionsAction,
  type AttachableQuestion,
} from "@/modules/questions/bank-actions";
import { QUESTION_TYPE_LABELS } from "@/modules/questions/content-schemas";

export function AddFromBankDialog({
  gameId,
  questId,
}: {
  gameId: string;
  questId?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [questions, setQuestions] = useState<AttachableQuestion[] | null>(null);
  const [search, setSearch] = useState("");
  const [attaching, setAttaching] = useState<string | null>(null);

  useEffect(() => {
    if (open && questions === null) {
      void listAttachableQuestionsAction({ gameId }).then((result) => {
        if (result.ok) {
          setQuestions(result.data.questions);
        } else {
          toast.error(result.error);
        }
      });
    }
  }, [open, questions, gameId]);

  const filtered = useMemo(() => {
    if (!questions) {
      return [];
    }
    const needle = search.trim().toLowerCase();
    if (!needle) {
      return questions;
    }
    return questions.filter((question) =>
      question.stem.toLowerCase().includes(needle),
    );
  }, [questions, search]);

  async function handleAttach(questionId: string) {
    setAttaching(questionId);
    try {
      const result = await attachQuestionAction({ gameId, questionId, questId });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Question added to the game");
      setQuestions(
        (previous) =>
          previous?.filter((question) => question.id !== questionId) ?? null,
      );
      router.refresh();
    } finally {
      setAttaching(null);
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        From bank
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Add questions from your banks</DialogTitle>
            <DialogDescription>
              Reuse any question you have written — the same question can live
              in several games at once.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <Input
              value={search}
              placeholder="Search question text…"
              aria-label="Search questions"
              onChange={(event) => setSearch(event.target.value)}
            />
            {questions === null ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : filtered.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {questions.length === 0
                  ? "Every question you own is already in this game."
                  : "No questions match your search."}
              </p>
            ) : (
              <ul className="space-y-2">
                {filtered.map((question) => (
                  <li
                    key={question.id}
                    className="flex items-start justify-between gap-3 rounded-lg border p-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="line-clamp-2 text-sm font-medium">
                        {question.stem}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant="secondary">
                          {QUESTION_TYPE_LABELS[question.type]}
                        </Badge>
                        <Badge variant="outline">{question.points} pts</Badge>
                        <Badge variant="outline">{question.bankName}</Badge>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      disabled={attaching === question.id}
                      onClick={() => handleAttach(question.id)}
                    >
                      {attaching === question.id ? "Adding…" : "Add"}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
