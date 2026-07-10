import { z } from "zod";

import { THEME_KEYS } from "@/modules/games/themes";

export const createGameSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(120),
  subject: z.string().trim().min(1, "Subject is required").max(80),
  audience: z.string().trim().min(1, "Audience is required").max(80),
  description: z.string().trim().max(2000).default(""),
  themeKey: z.enum(THEME_KEYS).default("classic"),
});

export type CreateGameInput = z.infer<typeof createGameSchema>;
// What the form submits (before Zod applies defaults).
export type CreateGameFormValues = z.input<typeof createGameSchema>;

export const updateGameSchema = z.object({
  gameId: z.cuid(),
  title: z.string().trim().min(1, "Title is required").max(120),
  subject: z.string().trim().min(1, "Subject is required").max(80),
  audience: z.string().trim().min(1, "Audience is required").max(80),
  description: z.string().trim().max(2000).default(""),
  themeKey: z.enum(THEME_KEYS),
});

export type UpdateGameInput = z.infer<typeof updateGameSchema>;

export const gameIdSchema = z.object({
  gameId: z.cuid(),
});
