import type { Metadata } from "next";
import { notFound as nextNotFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { isAppError } from "@/lib/errors";
import { requireCreatorPage } from "@/modules/auth/guards";
import { listBankQuestions } from "@/modules/questions/bank-service";
import { BankQuestionActions } from "@/modules/questions/components/BankQuestionActions";
import type { EditorQuestion } from "@/modules/questions/components/QuestionEditorDialog";
import {
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  questionContentSchema,
  questionImageSchema,
  questionAudioSchema,
  type QuestionTypeKey,
} from "@/modules/questions/content-schemas";
import { getOwnedBank } from "@/modules/questions/service";
import { ImportExportPanel } from "@/modules/questions/components/ImportExportPanel";

export const metadata: Metadata = {
  title: "Bank — QuestForge",
};

interface BankPageProps {
  params: Promise<{ bankId: string }>;
  searchParams: Promise<{ q?: string; type?: string; archived?: string }>;
}

export default async function BankPage({ params, searchParams }: BankPageProps) {
  const { bankId } = await params;
  const { q, type, archived } = await searchParams;
  const { creatorId } = await requireCreatorPage();

  let bank;
  try {
    bank = await getOwnedBank(creatorId, bankId);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") {
      nextNotFound();
    }
    throw error;
  }

  const typeFilter = QUESTION_TYPES.includes(type as QuestionTypeKey)
    ? (type as QuestionTypeKey)
    : undefined;
  const questions = await listBankQuestions(creatorId, bankId, {
    search: q,
    type: typeFilter,
    includeArchived: archived === "1",
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{bank.name}</h1>
          <p className="text-sm text-muted-foreground">
            {bank.description || "Reusable questions."}
          </p>
        </div>
        <LinkButton variant="outline" href="/banks">
          All banks
        </LinkButton>
      </div>

      <ImportExportPanel bankId={bank.id} bankName={bank.name} />

      <Card>
        <CardHeader>
          <CardTitle>Questions</CardTitle>
          <CardDescription>
            {questions.length} shown. Archived questions stay out of games but
            keep their history.
          </CardDescription>
          <form className="flex flex-wrap gap-2 pt-2" method="GET">
            <Input
              name="q"
              defaultValue={q ?? ""}
              placeholder="Search question text…"
              aria-label="Search questions"
              className="max-w-xs"
            />
            <select
              name="type"
              defaultValue={typeFilter ?? ""}
              aria-label="Filter by type"
              className="h-8 rounded-md border bg-background px-2 text-sm"
            >
              <option value="">All types</option>
              {QUESTION_TYPES.map((key) => (
                <option key={key} value={key}>
                  {QUESTION_TYPE_LABELS[key]}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                name="archived"
                value="1"
                defaultChecked={archived === "1"}
                className="size-4 accent-primary"
              />
              Include archived
            </label>
            <Button type="submit" variant="outline" size="sm">
              Filter
            </Button>
          </form>
        </CardHeader>
        <CardContent>
          {questions.length === 0 ? (
            <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
              No questions match. Create questions here or inside a game — they
              all live in banks.
            </p>
          ) : (
            <ul className="space-y-3">
              {questions.map((question) => {
                const content = questionContentSchema.safeParse(
                  question.content,
                );
                if (!content.success) {
                  return null;
                }
                const image = questionImageSchema.safeParse(question.image);
                const audio = questionAudioSchema.safeParse(question.audio);
                const editorQuestion: EditorQuestion = {
                  id: question.id,
                  type: question.type as QuestionTypeKey,
                  stem: question.stem,
                  explanation: question.explanation,
                  hint: question.hint,
                  difficulty: question.difficulty,
                  points: question.points,
                  tags: question.tags,
                  image: image.success ? image.data : null,
                  audio: audio.success ? audio.data : null,
                  content: content.data,
                };
                const isArchived = question.deletedAt !== null;
                return (
                  <li
                    key={question.id}
                    className="flex flex-col gap-2 rounded-lg border p-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="font-medium">{question.stem}</p>
                      <div className="flex flex-wrap gap-2">
                        <Badge>
                          {QUESTION_TYPE_LABELS[question.type as QuestionTypeKey]}
                        </Badge>
                        <Badge variant="secondary">{question.points} pts</Badge>
                        <Badge variant="outline">
                          Difficulty {question.difficulty}/5
                        </Badge>
                        <Badge variant="outline">
                          {question.usedInGames === 0
                            ? "Not in any game"
                            : `In ${question.usedInGames} ${question.usedInGames === 1 ? "game" : "games"}`}
                        </Badge>
                        {isArchived ? (
                          <Badge variant="destructive">archived</Badge>
                        ) : null}
                      </div>
                    </div>
                    <BankQuestionActions
                      bankId={bank.id}
                      question={editorQuestion}
                      archived={isArchived}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
