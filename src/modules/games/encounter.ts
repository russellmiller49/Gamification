import { z } from "zod";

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
 */
export const encounterConfigSchema = z.object({
  questionCount: z.number().int().min(1).nullable().default(null),
  requiredCorrect: z.number().int().min(1).nullable().default(null),
  // Attempts allowed per question (1 = no retries). Only the first attempt
  // scores points; retries serve mastery and requiredCorrect.
  maxAttempts: z.number().int().min(1).max(10).default(1),
});

export type EncounterConfig = z.infer<typeof encounterConfigSchema>;

export const DEFAULT_ENCOUNTER: EncounterConfig = {
  questionCount: null,
  requiredCorrect: null,
  maxAttempts: 1,
};

export function parseEncounterConfig(raw: unknown): EncounterConfig {
  if (raw === null || raw === undefined) {
    return DEFAULT_ENCOUNTER;
  }
  const parsed = encounterConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_ENCOUNTER;
}
