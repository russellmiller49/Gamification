"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface AccessGateProps {
  slug: string;
  title: string;
  mode: "PASSWORD" | "ACCESS_CODE";
}

/** Password / access-code prompt shown before a protected game. */
export function AccessGate({ slug, title, mode }: AccessGateProps) {
  const router = useRouter();
  const [secret, setSecret] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (secret.trim().length === 0) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/play/${slug}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "PASSWORD" ? { password: secret } : { code: secret },
        ),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setError(body?.error?.message ?? "That didn't work — try again.");
        return;
      }
      router.refresh();
    } catch {
      setError("Connection problem — please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border bg-background p-8 text-center shadow-sm">
        <div className="space-y-1">
          <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
            {mode === "PASSWORD" ? "Password required" : "Access code required"}
          </p>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">
            {mode === "PASSWORD"
              ? "Enter the password you were given to play this game."
              : "Enter the access code you were given to play this game."}
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <label htmlFor="game-secret" className="sr-only">
            {mode === "PASSWORD" ? "Password" : "Access code"}
          </label>
          <input
            id="game-secret"
            type={mode === "PASSWORD" ? "password" : "text"}
            value={secret}
            autoComplete="off"
            placeholder={mode === "PASSWORD" ? "Password" : "e.g. TR7QKM"}
            onChange={(event) => setSecret(event.target.value)}
            className={`h-11 w-full rounded-md border bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              mode === "ACCESS_CODE" ? "text-center uppercase tracking-widest" : ""
            }`}
          />
          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={submitting || secret.trim().length === 0}
            className="h-11 w-full rounded-md bg-primary text-base font-semibold text-primary-foreground transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
          >
            {submitting ? "Checking…" : "Enter"}
          </button>
        </form>
      </div>
    </main>
  );
}
