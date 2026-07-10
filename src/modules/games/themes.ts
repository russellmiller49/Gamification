/**
 * Theme presets. A code-side registry (not a DB enum) so new themes never
 * require a migration. Phase 4 replaces this with a full theme editor; the
 * shape here is deliberately minimal.
 */
export interface ThemePreset {
  label: string;
  description: string;
  /** Tailwind classes for the learner runtime shell. */
  shellClass: string;
  /** Tailwind classes for the runtime accent surfaces (progress, buttons). */
  accentClass: string;
  /** What experience points are called in this theme. */
  xpLabel: string;
}

export const THEMES: Record<string, ThemePreset> = {
  classic: {
    label: "Classic",
    description: "Neutral, distraction-free styling.",
    shellClass: "bg-slate-50 text-slate-900",
    accentClass: "bg-slate-900 text-slate-50",
    xpLabel: "XP",
  },
  "emerald-quest": {
    label: "Emerald Quest",
    description: "A bright adventure look for younger learners.",
    shellClass: "bg-emerald-50 text-emerald-950",
    accentClass: "bg-emerald-600 text-white",
    xpLabel: "Gems",
  },
  "deep-space": {
    label: "Deep Space",
    description: "Dark exploration styling for science topics.",
    shellClass: "bg-slate-950 text-slate-100",
    accentClass: "bg-indigo-500 text-white",
    xpLabel: "Fuel",
  },
  clinical: {
    label: "Clinical Professional",
    description: "Minimal interface for professional education.",
    shellClass: "bg-white text-zinc-900",
    accentClass: "bg-sky-700 text-white",
    xpLabel: "Points",
  },
};

export const THEME_KEYS = Object.keys(THEMES) as [string, ...string[]];

export function getTheme(themeKey: string): ThemePreset {
  return THEMES[themeKey] ?? THEMES["classic"]!;
}
