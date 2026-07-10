"use client";

import type { ThemePreset } from "@/modules/games/themes";
import type { QuestState } from "@/modules/runtime/plan";
import type { PlayerGameView } from "@/modules/runtime/player-view";

interface QuestMapProps {
  view: PlayerGameView;
  questStates: QuestState[];
  theme: ThemePreset;
  onEnterQuest: (questId: string) => void;
}

/**
 * Chapter/quest progression screen. Quests unlock sequentially: a quest is
 * playable once every quest before it (across chapters) is cleared.
 */
export function QuestMap({
  view,
  questStates,
  theme,
  onEnterQuest,
}: QuestMapProps) {
  const stateByQuest = new Map(questStates.map((s) => [s.questId, s]));

  // Sequential unlock, computed up front: quest N is playable once quests
  // 0..N-1 (across chapters) are all satisfied.
  const unlockedByQuest = new Map<string, boolean>();
  {
    let previousSatisfied = true;
    for (const chapter of view.chapters) {
      for (const quest of chapter.quests) {
        unlockedByQuest.set(quest.id, previousSatisfied);
        previousSatisfied =
          previousSatisfied && (stateByQuest.get(quest.id)?.satisfied ?? false);
      }
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      {view.chapters.map((chapter) => (
        <section key={chapter.id} className="space-y-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight">
              {chapter.title}
            </h2>
            {chapter.description ? (
              <p className="text-sm opacity-80">{chapter.description}</p>
            ) : null}
          </div>
          <ol className="space-y-2">
            {chapter.quests.map((quest) => {
              const state = stateByQuest.get(quest.id);
              const unlocked = unlockedByQuest.get(quest.id) ?? false;
              const satisfied = state?.satisfied ?? false;

              return (
                <li key={quest.id}>
                  <div
                    className={`flex items-center gap-3 rounded-xl border bg-background/80 p-4 ${
                      unlocked ? "" : "opacity-60"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                        satisfied
                          ? "bg-green-600 text-white"
                          : unlocked
                            ? theme.accentClass
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {satisfied ? "✓" : unlocked ? "▶" : "🔒"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{quest.title}</p>
                      <p className="text-sm opacity-80">
                        {quest.description ||
                          `${state?.planned ?? quest.activities.length} ${
                            (state?.planned ?? quest.activities.length) === 1
                              ? "question"
                              : "questions"
                          }`}
                        {quest.requiredCorrect !== null
                          ? ` · clear with ${quest.requiredCorrect} correct`
                          : ""}
                        {` · ${quest.xpReward} ${theme.xpLabel}`}
                      </p>
                      {state && state.answered > 0 && !satisfied ? (
                        <p className="text-xs opacity-70">
                          {state.answered}/{state.planned} answered ·{" "}
                          {state.correct} correct
                        </p>
                      ) : null}
                    </div>
                    {satisfied ? (
                      <span className="shrink-0 rounded-full border px-3 py-1 text-xs font-medium">
                        Cleared
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!unlocked}
                        onClick={() => onEnterQuest(quest.id)}
                        className={`h-10 shrink-0 rounded-md px-4 text-sm font-semibold transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 ${theme.accentClass}`}
                      >
                        {state && state.answered > 0 ? "Continue" : "Start"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
