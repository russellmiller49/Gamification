import { z } from "zod";

/**
 * Per-quest encounter configuration.
 * - questionCount: how many of the quest's questions each session plays
 *   (null = all). Selection is random per session but stable across refreshes.
 * - requiredCorrect: clears the quest EARLY once this many are answered
 *   correctly (null = off). Never blocks: answering every planned question
 *   always completes the quest regardless of correctness — no dead ends,
 *   no punishment loops. Retries/remediation arrive in a later phase.
 */
export const encounterConfigSchema = z.object({
  questionCount: z.number().int().min(1).nullable().default(null),
  requiredCorrect: z.number().int().min(1).nullable().default(null),
});

export type EncounterConfig = z.infer<typeof encounterConfigSchema>;

export const DEFAULT_ENCOUNTER: EncounterConfig = {
  questionCount: null,
  requiredCorrect: null,
};

export function parseEncounterConfig(raw: unknown): EncounterConfig {
  if (raw === null || raw === undefined) {
    return DEFAULT_ENCOUNTER;
  }
  const parsed = encounterConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_ENCOUNTER;
}
