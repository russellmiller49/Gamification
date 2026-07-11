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
  /** Nodes with at least one attempt. */
  answered: number;
  /** Nodes answered correctly (on any attempt). */
  correct: number;
  /** Nodes that are settled: correct, or out of attempts. */
  resolved: number;
  requiredCorrect: number | null;
  maxAttempts: number;
  satisfied: boolean;
}

/** Per-node attempt rollup: how many tries, and whether any was correct. */
export function rollupAttempts(
  responses: { activityNodeId: string; isCorrect: boolean }[],
): Map<string, { attempts: number; anyCorrect: boolean }> {
  const byNode = new Map<string, { attempts: number; anyCorrect: boolean }>();
  for (const response of responses) {
    const entry = byNode.get(response.activityNodeId) ?? {
      attempts: 0,
      anyCorrect: false,
    };
    entry.attempts += 1;
    entry.anyCorrect = entry.anyCorrect || response.isCorrect;
    byNode.set(response.activityNodeId, entry);
  }
  return byNode;
}

/**
 * A quest is satisfied when every planned question is RESOLVED (answered
 * correctly, or attempts exhausted), or earlier once `requiredCorrect`
 * correct answers are in. It can never dead-end: exhausting every question
 * completes it, whatever the score.
 *
 * `extraAttempts` (battle-mode SHIELD power) raises individual nodes'
 * attempt budgets — an unresolved node stays open for the granted retries.
 */
export function computeQuestStates(
  definition: GameDefinition,
  plan: ActivityPlan,
  responses: { activityNodeId: string; isCorrect: boolean }[],
  extraAttempts?: ReadonlyMap<string, number>,
): QuestState[] {
  const byNode = rollupAttempts(responses);
  const states: QuestState[] = [];

  for (const chapter of definition.chapters) {
    for (const quest of chapter.quests) {
      const plannedIds = plan[quest.id] ?? [];
      const maxAttempts = quest.encounter.maxAttempts;
      let answered = 0;
      let correct = 0;
      let resolved = 0;
      for (const nodeId of plannedIds) {
        const entry = byNode.get(nodeId);
        if (entry) {
          answered += 1;
          const nodeMax = maxAttempts + (extraAttempts?.get(nodeId) ?? 0);
          if (entry.anyCorrect) {
            correct += 1;
          }
          if (entry.anyCorrect || entry.attempts >= nodeMax) {
            resolved += 1;
          }
        }
      }
      const required = quest.encounter.requiredCorrect;
      const satisfied =
        plannedIds.length > 0 &&
        (resolved >= plannedIds.length ||
          (required !== null && correct >= required));
      states.push({
        questId: quest.id,
        title: quest.title,
        xpReward: quest.xpReward,
        planned: plannedIds.length,
        answered,
        correct,
        resolved,
        requiredCorrect: required,
        maxAttempts,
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
