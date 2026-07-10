"use client";

import type { RuntimeTheme } from "@/modules/games/themes";

interface CompletionScreenProps {
  title: string;
  score: number;
  maxScore: number;
  correctCount: number;
  totalQuestions: number;
  xpEarned: number;
  showXp: boolean;
  levelName: string | null;
  theme: RuntimeTheme;
  onReplay: () => void;
}

export function CompletionScreen({
  title,
  score,
  maxScore,
  correctCount,
  totalQuestions,
  xpEarned,
  showXp,
  levelName,
  theme,
  onReplay,
}: CompletionScreenProps) {
  const percent =
    maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-6 rounded-2xl border bg-background/80 p-8 text-center shadow-sm">
      <div className="space-y-1">
        <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
          {theme.completionMessage}
        </p>
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {levelName ? (
          <p className="text-sm font-semibold">Level reached: {levelName}</p>
        ) : null}
      </div>

      <div
        className={`flex size-32 flex-col items-center justify-center rounded-full ${theme.accentClass}`}
        style={theme.accentStyle}
        role="img"
        aria-label={`Score: ${percent} percent`}
      >
        <span className="text-4xl font-bold">{percent}%</span>
        <span className="text-xs font-medium opacity-90">score</span>
      </div>

      <dl className="grid w-full max-w-sm grid-cols-3 gap-3 text-center">
        <div className="rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground">Points</dt>
          <dd className="text-lg font-semibold">
            {score}/{maxScore}
          </dd>
        </div>
        <div className="rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground">Correct</dt>
          <dd className="text-lg font-semibold">
            {correctCount}/{totalQuestions}
          </dd>
        </div>
        {showXp ? (
          <div className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">{theme.xpLabel}</dt>
            <dd className="text-lg font-semibold">{xpEarned}</dd>
          </div>
        ) : null}
      </dl>

      <button
        type="button"
        onClick={onReplay}
        className="h-10 rounded-md border px-5 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        Play again
      </button>
    </div>
  );
}
