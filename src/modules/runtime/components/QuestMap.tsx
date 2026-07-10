"use client";

import type { RuntimeTheme } from "@/modules/games/themes";
import type { QuestState } from "@/modules/runtime/plan";
import type { PlayerGameView } from "@/modules/runtime/player-view";

interface QuestMapProps {
  view: PlayerGameView;
  questStates: QuestState[];
  theme: RuntimeTheme;
  onEnterQuest: (questId: string) => void;
}

interface QuestStatus {
  questId: string;
  title: string;
  description: string;
  xpReward: number;
  requiredCorrect: number | null;
  chapterTitle: string;
  unlocked: boolean;
  satisfied: boolean;
  answered: number;
  planned: number;
  correct: number;
  /** 1-based position across the whole game. */
  position: number;
}

function computeStatuses(
  view: PlayerGameView,
  questStates: QuestState[],
): QuestStatus[] {
  const stateByQuest = new Map(questStates.map((s) => [s.questId, s]));
  const statuses: QuestStatus[] = [];
  let previousSatisfied = true;
  let position = 0;
  for (const chapter of view.chapters) {
    for (const quest of chapter.quests) {
      position += 1;
      const state = stateByQuest.get(quest.id);
      const satisfied = state?.satisfied ?? false;
      statuses.push({
        questId: quest.id,
        title: quest.title,
        description: quest.description,
        xpReward: quest.xpReward,
        requiredCorrect: quest.requiredCorrect,
        chapterTitle: chapter.title,
        unlocked: previousSatisfied,
        satisfied,
        answered: state?.answered ?? 0,
        planned: state?.planned ?? quest.activities.length,
        correct: state?.correct ?? 0,
        position,
      });
      previousSatisfied = previousSatisfied && satisfied;
    }
  }
  return statuses;
}

/**
 * Chapter/quest progression. With a configured map image, quests render as
 * positioned nodes on the map; otherwise as a chapter list. Quests unlock
 * sequentially across the whole game.
 */
export function QuestMap({
  view,
  questStates,
  theme,
  onEnterQuest,
}: QuestMapProps) {
  const statuses = computeStatuses(view, questStates);
  const map = view.game.map;
  const mapImageUrl = view.game.mapImageUrl;

  if (map && mapImageUrl) {
    const nodeByQuest = new Map(map.nodes.map((node) => [node.questId, node]));
    const placed = statuses.filter((status) => nodeByQuest.has(status.questId));
    const unplaced = statuses.filter(
      (status) => !nodeByQuest.has(status.questId),
    );

    return (
      <div className="mx-auto w-full max-w-3xl space-y-4">
        <div className="relative overflow-hidden rounded-2xl border shadow-sm">
          {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URL */}
          <img src={mapImageUrl} alt={map.altText} className="block w-full" />
          {placed.map((status) => {
            const node = nodeByQuest.get(status.questId)!;
            const stateLabel = status.satisfied
              ? "cleared"
              : status.unlocked
                ? status.answered > 0
                  ? "in progress"
                  : "ready to start"
                : "locked";
            return (
              <button
                key={status.questId}
                type="button"
                disabled={!status.unlocked || status.satisfied}
                onClick={() => onEnterQuest(status.questId)}
                aria-label={`${status.title} (${status.chapterTitle}) — ${stateLabel}`}
                title={`${status.title} — ${stateLabel}`}
                style={{
                  left: `${node.x}%`,
                  top: `${node.y}%`,
                  ...(status.satisfied
                    ? { backgroundColor: "#16a34a", color: "#ffffff" }
                    : status.unlocked
                      ? (theme.accentStyle ?? {})
                      : { backgroundColor: "#6b7280", color: "#ffffff" }),
                }}
                className={`absolute flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-sm font-bold shadow-md transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 enabled:hover:scale-110 ${
                  status.satisfied || !status.unlocked
                    ? ""
                    : theme.accentClass
                }`}
              >
                {status.satisfied ? "✓" : status.unlocked ? status.position : "🔒"}
              </button>
            );
          })}
        </div>
        <p className="text-center text-sm opacity-80">
          Pick an unlocked quest on the map to play it.
        </p>
        {unplaced.length > 0 ? (
          <QuestList
            statuses={unplaced}
            theme={theme}
            onEnterQuest={onEnterQuest}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <QuestList statuses={statuses} theme={theme} onEnterQuest={onEnterQuest} />
    </div>
  );
}

function QuestList({
  statuses,
  theme,
  onEnterQuest,
}: {
  statuses: QuestStatus[];
  theme: RuntimeTheme;
  onEnterQuest: (questId: string) => void;
}) {
  const chapters = new Map<string, QuestStatus[]>();
  for (const status of statuses) {
    const list = chapters.get(status.chapterTitle) ?? [];
    list.push(status);
    chapters.set(status.chapterTitle, list);
  }

  return (
    <div className="space-y-6">
      {[...chapters.entries()].map(([chapterTitle, quests]) => (
        <section key={chapterTitle} className="space-y-3">
          <h2 className="text-lg font-bold tracking-tight">{chapterTitle}</h2>
          <ol className="space-y-2">
            {quests.map((status) => (
              <li key={status.questId}>
                <div
                  className={`flex items-center gap-3 rounded-xl border bg-background/80 p-4 ${
                    status.unlocked ? "" : "opacity-60"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                      status.satisfied
                        ? "bg-green-600 text-white"
                        : status.unlocked
                          ? theme.accentClass
                          : "bg-muted text-muted-foreground"
                    }`}
                    style={
                      status.satisfied
                        ? undefined
                        : status.unlocked
                          ? theme.accentStyle
                          : undefined
                    }
                  >
                    {status.satisfied ? "✓" : status.unlocked ? "▶" : "🔒"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{status.title}</p>
                    <p className="text-sm opacity-80">
                      {status.description ||
                        `${status.planned} ${status.planned === 1 ? "question" : "questions"}`}
                      {status.requiredCorrect !== null
                        ? ` · clear with ${status.requiredCorrect} correct`
                        : ""}
                      {` · ${status.xpReward} ${theme.xpLabel}`}
                    </p>
                    {status.answered > 0 && !status.satisfied ? (
                      <p className="text-xs opacity-70">
                        {status.answered}/{status.planned} answered ·{" "}
                        {status.correct} correct
                      </p>
                    ) : null}
                  </div>
                  {status.satisfied ? (
                    <span className="shrink-0 rounded-full border px-3 py-1 text-xs font-medium">
                      Cleared
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!status.unlocked}
                      onClick={() => onEnterQuest(status.questId)}
                      className={`h-10 shrink-0 rounded-md px-4 text-sm font-semibold transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 ${theme.accentClass}`}
                      style={theme.accentStyle}
                    >
                      {status.answered > 0 ? "Continue" : "Start"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
