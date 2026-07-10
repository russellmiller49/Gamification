"use client";

import type { ThemePreset } from "@/modules/games/themes";
import type { PlayerQuestion } from "@/modules/runtime/player-view";

export interface FeedbackData {
  isCorrect: boolean;
  correctOptionId: string;
  explanation: string | null;
  pointsAwarded: number;
}

interface QuestionCardProps {
  question: PlayerQuestion;
  questTitle: string;
  index: number;
  total: number;
  selectedOptionId: string | null;
  feedback: FeedbackData | null;
  submitting: boolean;
  isLast: boolean;
  theme: ThemePreset;
  onSelect: (optionId: string) => void;
  onSubmit: () => void;
  onNext: () => void;
}

export function QuestionCard({
  question,
  questTitle,
  index,
  total,
  selectedOptionId,
  feedback,
  submitting,
  isLast,
  theme,
  onSelect,
  onSubmit,
  onNext,
}: QuestionCardProps) {
  const answered = feedback !== null;

  return (
    <div className="mx-auto w-full max-w-xl space-y-5 rounded-2xl border bg-background/80 p-6 shadow-sm sm:p-8">
      <div className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {questTitle} · Question {index + 1} of {total}
        </p>
        <h2 className="text-xl font-semibold leading-snug">{question.stem}</h2>
      </div>

      <div role="radiogroup" aria-label="Answer options" className="space-y-2">
        {question.options.map((option) => {
          const isSelected = option.id === selectedOptionId;
          const isCorrectOption =
            answered && option.id === feedback.correctOptionId;
          const isWrongPick =
            answered && isSelected && !feedback.isCorrect;

          let stateClass =
            "border hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";
          if (isCorrectOption) {
            stateClass =
              "border-2 border-green-600 bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100";
          } else if (isWrongPick) {
            stateClass =
              "border-2 border-red-600 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100";
          } else if (isSelected) {
            stateClass = "border-2 border-foreground bg-muted";
          }

          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={answered || submitting}
              onClick={() => onSelect(option.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-4 py-3 text-left text-base outline-none transition-colors disabled:cursor-default ${stateClass}`}
            >
              <span className="flex-1">{option.text}</span>
              {isCorrectOption ? (
                <span aria-hidden className="font-semibold">
                  ✓
                </span>
              ) : null}
              {isWrongPick ? (
                <span aria-hidden className="font-semibold">
                  ✕
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {answered ? (
        <div
          role="status"
          className={`space-y-1 rounded-lg p-4 ${
            feedback.isCorrect
              ? "bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100"
              : "bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100"
          }`}
        >
          <p className="font-semibold">
            {feedback.isCorrect
              ? `Correct! +${feedback.pointsAwarded} points`
              : "Not quite."}
          </p>
          {feedback.explanation ? (
            <p className="text-sm">{feedback.explanation}</p>
          ) : null}
        </div>
      ) : null}

      <div className="flex justify-end">
        {answered ? (
          <button
            type="button"
            onClick={onNext}
            className={`h-11 rounded-md px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 ${theme.accentClass}`}
          >
            {isLast ? "Finish" : "Next"}
          </button>
        ) : (
          <button
            type="button"
            onClick={onSubmit}
            disabled={!selectedOptionId || submitting}
            className={`h-11 rounded-md px-6 text-base font-semibold transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 ${theme.accentClass}`}
          >
            {submitting ? "Checking…" : "Submit answer"}
          </button>
        )}
      </div>
    </div>
  );
}
