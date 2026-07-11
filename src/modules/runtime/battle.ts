import type { McqSingleContent } from "@/modules/questions/content-schemas";
import {
  BESTIARY,
  BESTIARY_KEYS,
  type BestiaryKey,
} from "@/modules/runtime/bestiary";
import type { QuestState } from "@/modules/runtime/plan";
import { seededShuffle } from "@/modules/runtime/player-view";

/**
 * Battle-mode math. Pure and derived entirely from the response / power-spend
 * history, so the server can recompute (and therefore trust) every value on
 * any request — the client never asserts battle state.
 *
 * Invariants:
 * - Enemy HP is a projection of QuestState: hp === 0 exactly when the quest
 *   is satisfied. Battles cannot disagree with quest-clear logic and cannot
 *   be lost.
 * - Powers assist; they NEVER change scoring. Only attempt 1 scores, with or
 *   without powers.
 */

export const POWER_KINDS = ["FIFTY_FIFTY", "SHIELD", "SKIP"] as const;
export type PowerKind = (typeof POWER_KINDS)[number];

/** Every N consecutive first-attempt corrects earns one power token. */
export const STREAK_PER_TOKEN = 2;
/** Lifetime earn cap per session — keeps hoarding from trivializing bosses. */
export const TOKEN_CAP = 9;
export const POWER_COST = 1;
export const SHIELD_EXTRA_ATTEMPTS = 1;
/**
 * A first-attempt correct inside this window is a CRITICAL HIT: it counts
 * double toward the token streak (speed is rewarded, slowness never
 * punished). responseTimeMs is client-reported, so crits are deliberately
 * limited to pacing assist tokens — never scores.
 */
export const CRIT_WINDOW_MS = 12_000;

export interface BattleResponseRow {
  activityNodeId: string;
  isCorrect: boolean;
  attemptNumber: number;
  responseTimeMs?: number | null;
}

/** Fast + right + first try = crit. */
export function isCritRow(row: BattleResponseRow): boolean {
  return (
    row.attemptNumber === 1 &&
    row.isCorrect &&
    row.responseTimeMs !== null &&
    row.responseTimeMs !== undefined &&
    row.responseTimeMs <= CRIT_WINDOW_MS
  );
}

export interface PowerSpendRow {
  activityNodeId: string;
  kind: PowerKind;
}

export interface BattleProgress {
  /** Current run of consecutive first-attempt corrects. */
  streak: number;
  tokensEarned: number;
  tokensSpent: number;
  tokensAvailable: number;
}

/**
 * Streaks count FIRST attempts only, in submission order: a correct first
 * attempt extends the run (a CRIT counts double), a wrong one resets it,
 * and retry rows (attemptNumber > 1) neither extend nor break it. `streak`
 * is the charge units of the current unbroken run. `rows` must be ordered
 * by creation time.
 */
export function computeBattleProgress(
  responses: BattleResponseRow[],
  spends: PowerSpendRow[],
): BattleProgress {
  let streak = 0;
  let charge = 0; // units toward the next token within the current run
  let tokensEarned = 0;
  for (const row of responses) {
    if (row.attemptNumber !== 1) {
      continue;
    }
    if (row.isCorrect) {
      const units = isCritRow(row) ? 2 : 1;
      streak += units;
      charge += units;
      while (charge >= STREAK_PER_TOKEN) {
        charge -= STREAK_PER_TOKEN;
        if (tokensEarned < TOKEN_CAP) {
          tokensEarned += 1;
        }
      }
    } else {
      streak = 0;
      charge = 0;
    }
  }
  const tokensSpent = spends.length * POWER_COST;
  return {
    streak,
    tokensEarned,
    tokensSpent,
    tokensAvailable: Math.max(0, tokensEarned - tokensSpent),
  };
}

export interface EnemyHp {
  hp: number;
  maxHp: number;
}

/**
 * The enemy's health bar for a quest. maxHp is the number of "hits" the
 * quest can take: requiredCorrect when set (early clear = knockout), else
 * every planned question. hp reaches 0 exactly when the quest is satisfied:
 * correct answers land hits, and a question resolved wrong counts as the
 * enemy wearing itself out (framed as its own exhaustion, never as learner
 * failure).
 */
export function enemyHpFor(
  state: Pick<QuestState, "planned" | "correct" | "resolved" | "requiredCorrect">,
): EnemyHp {
  const maxHp = state.requiredCorrect ?? state.planned;
  const hp = Math.max(
    0,
    Math.min(maxHp - state.correct, state.planned - state.resolved),
  );
  return { hp, maxHp };
}

/** SHIELD spends as a per-node extra-attempt override map. */
export function extraAttemptsByNode(
  spends: PowerSpendRow[],
): Map<string, number> {
  const byNode = new Map<string, number>();
  for (const spend of spends) {
    if (spend.kind === "SHIELD") {
      byNode.set(
        spend.activityNodeId,
        (byNode.get(spend.activityNodeId) ?? 0) + SHIELD_EXTRA_ATTEMPTS,
      );
    }
  }
  return byNode;
}

/** 50/50 works only where eliminating wrong choices is meaningful. */
export function fiftyFiftyEligible(content: {
  kind: string;
  options?: { id: string }[];
}): boolean {
  return content.kind === "MCQ_SINGLE" && (content.options?.length ?? 0) >= 3;
}

/**
 * Deterministic elimination for 50/50: seeded shuffle of the wrong option
 * ids, then take min(max(1, ceil(wrong/2)), wrong - 1) — on a classic
 * 4-option question that strikes 2, leaving the correct answer and one
 * decoy. Never includes the correct option; always leaves at least one
 * wrong option standing, so the answer is never derivable from the
 * eliminations.
 */
export function pickFiftyFiftyEliminations(
  content: McqSingleContent,
  seed: string,
): string[] {
  const wrongIds = content.options
    .map((option) => option.id)
    .filter((id) => id !== content.correctOptionId);
  const count = Math.min(
    Math.max(1, Math.ceil(wrongIds.length / 2)),
    wrongIds.length - 1,
  );
  return seededShuffle(wrongIds, seed).slice(0, count);
}

/**
 * Deterministic fallback creature for quests without an enemy config —
 * FNV-1a over the quest id, so the same quest always fields the same enemy.
 */
export function defaultEnemyFor(questId: string): {
  bestiaryKey: BestiaryKey;
  name: string;
} {
  let hash = 2166136261;
  for (let i = 0; i < questId.length; i += 1) {
    hash ^= questId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const key = BESTIARY_KEYS[(hash >>> 0) % BESTIARY_KEYS.length]!;
  return { bestiaryKey: key, name: BESTIARY[key].defaultName };
}
