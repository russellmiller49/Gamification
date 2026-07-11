"use client";

import type { RuntimeTheme } from "@/modules/games/themes";
import type { BestiaryKey } from "@/modules/runtime/bestiary";
import { BestiarySprite } from "@/modules/runtime/components/bestiary";

interface QuestDoneBattle {
  enemyName: string;
  bestiaryKey: BestiaryKey | null;
  imageUrl: string | null;
}

interface QuestDoneScreenProps {
  questTitle: string;
  xpAwarded: number;
  correct: number;
  planned: number;
  gameCompleted: boolean;
  theme: RuntimeTheme;
  /** Battle mode: show the defeated enemy instead of the plain check. */
  battle?: QuestDoneBattle | null;
  onContinue: () => void;
}

export function QuestDoneScreen({
  questTitle,
  xpAwarded,
  correct,
  planned,
  gameCompleted,
  theme,
  battle = null,
  onContinue,
}: QuestDoneScreenProps) {
  // Never negative: a scrappy win is still a win.
  const battleLine = battle
    ? correct >= planned
      ? `Flawless! You defeated ${battle.enemyName} — every hit landed.`
      : `You wore ${battle.enemyName} down — ${correct} of ${planned} hits landed.`
    : null;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-5 rounded-2xl border bg-background/80 p-8 text-center shadow-sm">
      {battle ? (
        <div aria-hidden className="h-28 w-28">
          {battle.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived storage URL
            <img
              src={battle.imageUrl}
              alt=""
              className="qf-enemy qf-enemy--defeated h-full w-full rounded-xl object-contain"
            />
          ) : battle.bestiaryKey ? (
            <BestiarySprite
              bestiaryKey={battle.bestiaryKey}
              state="defeated"
              accent={theme.accentStyle?.backgroundColor as string | undefined}
            />
          ) : null}
        </div>
      ) : (
        <div
          aria-hidden
          className={`flex size-20 items-center justify-center rounded-full text-3xl ${theme.accentClass}`}
          style={theme.accentStyle}
        >
          ✓
        </div>
      )}
      <div className="space-y-1">
        <p className="text-sm font-medium uppercase tracking-wide opacity-70">
          {battle ? "Enemy defeated!" : "Quest cleared"}
        </p>
        <h2 className="text-2xl font-bold tracking-tight">{questTitle}</h2>
        {battleLine ? <p className="text-sm opacity-80">{battleLine}</p> : null}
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
