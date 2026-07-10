"use client";

import { useState } from "react";

import type { ThemePreset } from "@/modules/games/themes";

interface StartScreenProps {
  title: string;
  description: string;
  subject: string;
  audience: string;
  questionCount: number;
  theme: ThemePreset;
  starting: boolean;
  onStart: (displayName: string) => void;
}

export function StartScreen({
  title,
  description,
  subject,
  audience,
  questionCount,
  theme,
  starting,
  onStart,
}: StartScreenProps) {
  const [displayName, setDisplayName] = useState("");

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-6 rounded-2xl border bg-background/80 p-8 text-center shadow-sm">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">
          {subject} · {audience}
        </p>
        {description ? (
          <p className="text-base text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">
        {questionCount} {questionCount === 1 ? "question" : "questions"} — your
        progress saves automatically as you play.
      </p>
      <form
        className="flex w-full max-w-sm flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          onStart(displayName.trim());
        }}
      >
        <label
          htmlFor="display-name"
          className="text-left text-sm font-medium"
        >
          Display name{" "}
          <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <input
          id="display-name"
          value={displayName}
          maxLength={60}
          onChange={(event) => setDisplayName(event.target.value)}
          placeholder="e.g. Alex"
          className="h-10 rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <button
          type="submit"
          disabled={starting}
          className={`h-11 rounded-md text-base font-semibold transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 ${theme.accentClass}`}
        >
          {starting ? "Starting…" : "Start"}
        </button>
      </form>
    </div>
  );
}
