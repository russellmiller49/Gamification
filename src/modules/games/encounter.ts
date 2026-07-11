import { z } from "zod";

import { BESTIARY_KEYS } from "@/modules/runtime/bestiary";

/** Custom enemy art. Alt text is required — publish validation enforces it. */
export const enemyImageSchema = z.object({
  assetId: z.string().min(1),
  altText: z.string().trim().min(1).max(300),
});

/**
 * Per-quest enemy for battle mode (cosmetic only — never affects grading or
 * quest satisfaction). All fields optional: a quest without config gets a
 * deterministic default creature at play time.
 */
export const enemyConfigSchema = z
  .object({
    name: z.string().trim().min(1).max(40).nullable().default(null),
    bestiaryKey: z.enum(BESTIARY_KEYS).nullable().default(null),
    image: enemyImageSchema.nullable().default(null),
    taunt: z.string().trim().min(1).max(200).nullable().default(null),
    /** Boss battles play an intro cinematic when one exists (cosmetic). */
    boss: z.boolean().default(false),
  })
  .refine((enemy) => !(enemy.bestiaryKey && enemy.image), {
    message: "Choose a creature or upload art, not both",
    path: ["image"],
  });

export type EnemyConfig = z.infer<typeof enemyConfigSchema>;

/**
 * Per-quest encounter configuration.
 * - questionCount: how many of the quest's questions each session plays
 *   (null = all). Selection is random per session but stable across refreshes.
 * - requiredCorrect: clears the quest EARLY once this many are answered
 *   correctly (null = off). Never blocks: resolving every planned question
 *   always completes the quest regardless of correctness — no dead ends,
 *   no punishment loops.
 * - maxAttempts: retries per question (1 = off). Only the first attempt
 *   scores points; later attempts count toward mastery/requiredCorrect.
 * - enemy: battle-mode opponent (shown only when the game's battle mechanic
 *   is on).
 */
export const encounterConfigSchema = z.object({
  questionCount: z.number().int().min(1).nullable().default(null),
  requiredCorrect: z.number().int().min(1).nullable().default(null),
  // Attempts allowed per question (1 = no retries). Only the first attempt
  // scores points; retries serve mastery and requiredCorrect.
  maxAttempts: z.number().int().min(1).max(10).default(1),
  enemy: enemyConfigSchema.nullable().default(null),
});

export type EncounterConfig = z.infer<typeof encounterConfigSchema>;

export const DEFAULT_ENCOUNTER: EncounterConfig = {
  questionCount: null,
  requiredCorrect: null,
  maxAttempts: 1,
  enemy: null,
};

export function parseEncounterConfig(raw: unknown): EncounterConfig {
  if (raw === null || raw === undefined) {
    return DEFAULT_ENCOUNTER;
  }
  const parsed = encounterConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_ENCOUNTER;
}
