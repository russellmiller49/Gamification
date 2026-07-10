"use client";

import type { RuntimeTheme } from "@/modules/games/themes";

interface QuestDoneScreenProps {
  questTitle: string;
  xpAwarded: number;
  correct: number;
  planned: number;
  gameCompleted: boolean;
  theme: RuntimeTheme;
  onContinue: () => void;
}

export function QuestDoneScreen({
  questTitle,
  xpAwarded,
  correct,
  planned,
  gameCompleted,
  theme,
  onContinue,
}: QuestDoneScreenProps) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-5 rounded-2xl border bg-background/80 p-8 text-center shadow-sm">
      <div
        aria-hidden
        className={`flex size-20 items-center justify-center rounded-full text-3xl ${theme.accentClass}`}
        style={theme.accentStyle}
      >
        ✓
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium uppercase tracking-wide opacity-70">
          Quest cleared
        </p>
        <h2 className="text-2xl font-bold tracking-tight">{questTitle}</h2>
        <p className="text-sm opacity-80">
          {correct} of {planned} correct
          {xpAwarded > 0 ? ` · +${xpAwarded} ${theme.xpLabel}` : ""}
        </p>
      </div>
      <button
        type="button"
        onClick={onContinue}
        className={`h-11 rounded-md px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 ${theme.accentClass}`}
        style={theme.accentStyle}
      >
        {gameCompleted ? "See your results" : "Back to the map"}
      </button>
    </div>
  );
}
