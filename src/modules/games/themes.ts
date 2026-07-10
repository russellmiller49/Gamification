import type * as React from "react";

import type { ThemeConfig } from "@/modules/games/customization";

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

// ---------------------------------------------------------------------------
// Runtime theme = preset + per-game overrides
// ---------------------------------------------------------------------------

export interface RuntimeTheme {
  shellClass: string;
  shellStyle: React.CSSProperties | undefined;
  accentClass: string;
  accentStyle: React.CSSProperties | undefined;
  xpLabel: string;
  completionMessage: string;
}

/** Black or white text, whichever contrasts better with a hex background. */
export function readableTextColor(hex: string): string {
  const value = hex.replace("#", "");
  const full =
    value.length === 3
      ? value
          .split("")
          .map((c) => c + c)
          .join("")
      : value;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.55 ? "#111111" : "#ffffff";
}

export function buildRuntimeTheme(
  themeKey: string,
  config: ThemeConfig,
): RuntimeTheme {
  const preset = getTheme(themeKey);
  const accentStyle = config.accentColor
    ? {
        backgroundColor: config.accentColor,
        color: readableTextColor(config.accentColor),
      }
    : undefined;
  const shellStyle = config.backgroundColor
    ? {
        backgroundColor: config.backgroundColor,
        color: readableTextColor(config.backgroundColor),
      }
    : undefined;
  return {
    // When a custom color is set, drop the preset color classes so the
    // inline style wins everywhere.
    shellClass: shellStyle ? "" : preset.shellClass,
    shellStyle,
    accentClass: accentStyle ? "" : preset.accentClass,
    accentStyle,
    xpLabel: config.xpLabel ?? preset.xpLabel,
    completionMessage: config.completionMessage ?? "Quest complete",
  };
}
