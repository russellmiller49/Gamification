import { z } from "zod";

import type { GameDefinition } from "@/modules/publishing/definition";
import { seededShuffle } from "@/modules/runtime/player-view";
import type { PlayerGameView } from "@/modules/runtime/player-view";

/**
 * Per-session encounter plan: which of each quest's activities THIS session
 * plays. Built once at session start (seeded by the session id, so random
 * subsets are stable across refreshes) and stored on the session row.
 */

export type ActivityPlan = Record<string, string[]>;

export const activityPlanSchema = z.record(
  z.string(),
  z.array(z.string().min(1)),
);

export function buildActivityPlan(
  definition: GameDefinition,
  seed: string,
): ActivityPlan {
  const plan: ActivityPlan = {};
  for (const chapter of definition.chapters) {
    for (const quest of chapter.quests) {
      const all = quest.activities.map((activity) => activity.id);
      const count = quest.encounter.questionCount;
      if (count === null || count >= all.length) {
        plan[quest.id] = all;
        continue;
      }
      // Random subset, but presented in authored order.
      const picked = new Set(
        seededShuffle(all, `${seed}:plan:${quest.id}`).slice(0, count),
      );
      plan[quest.id] = all.filter((id) => picked.has(id));
    }
  }
  return plan;
}

/** Fallback for sessions created before plans existed: play everything. */
export function fullPlan(definition: GameDefinition): ActivityPlan {
  const plan: ActivityPlan = {};
  for (const chapter of definition.chapters) {
    for (const quest of chapter.quests) {
      plan[quest.id] = quest.activities.map((activity) => activity.id);
    }
  }
  return plan;
}

export function parseActivityPlan(
  raw: unknown,
  definition: GameDefinition,
): ActivityPlan {
  const parsed = activityPlanSchema.safeParse(raw);
  if (!parsed.success) {
    return fullPlan(definition);
  }
  return parsed.data;
}

export function planTotal(plan: ActivityPlan): number {
  return Object.values(plan).reduce((sum, ids) => sum + ids.length, 0);
}

// ---------------------------------------------------------------------------
// Quest satisfaction
// ---------------------------------------------------------------------------

export interface QuestState {
  questId: string;
  title: string;
  xpReward: number;
  planned: number;
  answered: number;
  correct: number;
  requiredCorrect: number | null;
  satisfied: boolean;
}

/**
 * A quest is satisfied when every planned question is answered, or earlier
 * once `requiredCorrect` correct answers are in. It can never dead-end:
 * answering everything always completes it, whatever the score.
 */
export function computeQuestStates(
  definition: GameDefinition,
  plan: ActivityPlan,
  responses: { activityNodeId: string; isCorrect: boolean }[],
): QuestState[] {
  const byNode = new Map(responses.map((r) => [r.activityNodeId, r]));
  const states: QuestState[] = [];

  for (const chapter of definition.chapters) {
    for (const quest of chapter.quests) {
      const plannedIds = plan[quest.id] ?? [];
      let answered = 0;
      let correct = 0;
      for (const nodeId of plannedIds) {
        const response = byNode.get(nodeId);
        if (response) {
          answered += 1;
          if (response.isCorrect) {
            correct += 1;
          }
        }
      }
      const required = quest.encounter.requiredCorrect;
      const satisfied =
        plannedIds.length > 0 &&
        (answered >= plannedIds.length ||
          (required !== null && correct >= required));
      states.push({
        questId: quest.id,
        title: quest.title,
        xpReward: quest.xpReward,
        planned: plannedIds.length,
        answered,
        correct,
        requiredCorrect: required,
        satisfied,
      });
    }
  }
  return states;
}

export function allQuestsSatisfied(states: QuestState[]): boolean {
  return states.every((state) => state.satisfied);
}

/** Drop unplanned activities from the player's view of the game. */
export function filterViewToPlan(
  view: PlayerGameView,
  plan: ActivityPlan,
): PlayerGameView {
  return {
    ...view,
    chapters: view.chapters.map((chapter) => ({
      ...chapter,
      quests: chapter.quests.map((quest) => {
        const planned = new Set(plan[quest.id] ?? []);
        return {
          ...quest,
          activities: quest.activities.filter((activity) =>
            planned.has(activity.id),
          ),
        };
      }),
    })),
  };
}
