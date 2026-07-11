import { z } from "zod";

/**
 * Per-game customization stored as JSON on Game and frozen into snapshots:
 * - themeConfig: overrides on top of the preset (colors, terminology, copy)
 * - mapConfig: a visual quest map (uploaded image + positioned quest nodes)
 * - mechanics: which game systems are active (XP display, levels, focus mode)
 * All parse leniently with defaults so older rows/snapshots keep working.
 */

const hexColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Use a hex color like #4f46e5");

export const themeConfigSchema = z.object({
  /** Accent for buttons/progress; null → preset accent. */
  accentColor: hexColor.nullable().default(null),
  /** Page background behind the play surface; null → preset background. */
  backgroundColor: hexColor.nullable().default(null),
  /** What experience points are called; null → preset label. */
  xpLabel: z.string().trim().min(1).max(30).nullable().default(null),
  /** Headline on the completion screen; null → "Quest complete". */
  completionMessage: z.string().trim().min(1).max(120).nullable().default(null),
});

export type ThemeConfig = z.infer<typeof themeConfigSchema>;

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  accentColor: null,
  backgroundColor: null,
  xpLabel: null,
  completionMessage: null,
};

export function parseThemeConfig(raw: unknown): ThemeConfig {
  if (raw === null || raw === undefined) {
    return DEFAULT_THEME_CONFIG;
  }
  const parsed = themeConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_THEME_CONFIG;
}

// ---------------------------------------------------------------------------
// Map
// ---------------------------------------------------------------------------

export const mapNodeSchema = z.object({
  questId: z.string().min(1),
  /** Percent coordinates on the map image (0–100), so any size works. */
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
});

export const mapConfigSchema = z.object({
  assetId: z.string().min(1),
  altText: z.string().trim().min(1).max(300),
  nodes: z.array(mapNodeSchema).max(100),
});

export type MapConfig = z.infer<typeof mapConfigSchema>;

export function parseMapConfig(raw: unknown): MapConfig | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const parsed = mapConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

// ---------------------------------------------------------------------------
// Mechanics
// ---------------------------------------------------------------------------

export const levelSchema = z.object({
  name: z.string().trim().min(1).max(40),
  xp: z.number().int().min(0),
});

export const mechanicsSchema = z.object({
  /** Show XP in the runtime header and completion screen. */
  showXp: z.boolean().default(true),
  levels: z
    .object({
      enabled: z.boolean().default(false),
      thresholds: z.array(levelSchema).min(1).max(20).default([
        { name: "Novice", xp: 0 },
        { name: "Explorer", xp: 50 },
        { name: "Adept", xp: 120 },
        { name: "Master", xp: 250 },
      ]),
    })
    .default({
      enabled: false,
      thresholds: [
        { name: "Novice", xp: 0 },
        { name: "Explorer", xp: 50 },
        { name: "Adept", xp: 120 },
        { name: "Master", xp: 250 },
      ],
    }),
  /** Offer the distraction-free study interface on the start screen. */
  focusModeEnabled: z.boolean().default(false),
  /**
   * Quests play as turn-based monster battles. Purely presentational over
   * the encounter engine — cosmetic strikes, never punitive, never affects
   * scoring. Focus mode strips it.
   */
  battle: z
    .object({ enabled: z.boolean().default(false) })
    .default({ enabled: false }),
});

export type Mechanics = z.infer<typeof mechanicsSchema>;

export const DEFAULT_MECHANICS: Mechanics = mechanicsSchema.parse({});

export function parseMechanics(raw: unknown): Mechanics {
  if (raw === null || raw === undefined) {
    return DEFAULT_MECHANICS;
  }
  const parsed = mechanicsSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_MECHANICS;
}

/** The level a learner holds at a given XP (highest threshold reached). */
export function levelForXp(
  mechanics: Mechanics,
  xp: number,
): { name: string; index: number; next: { name: string; xp: number } | null } | null {
  if (!mechanics.levels.enabled) {
    return null;
  }
  const sorted = [...mechanics.levels.thresholds].sort((a, b) => a.xp - b.xp);
  let current = sorted[0] ?? null;
  let index = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    if (xp >= sorted[i]!.xp) {
      current = sorted[i]!;
      index = i;
    }
  }
  if (!current) {
    return null;
  }
  return { name: current.name, index, next: sorted[index + 1] ?? null };
}
