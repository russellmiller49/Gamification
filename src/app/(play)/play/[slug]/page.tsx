import type { Metadata } from "next";
import { cookies } from "next/headers";

import { buildRuntimeTheme } from "@/modules/games/themes";
import { accessCookieName } from "@/modules/runtime/access";
import { AccessGate } from "@/modules/runtime/components/AccessGate";
import { PlayerShell } from "@/modules/runtime/components/PlayerShell";
import { getPlayEntry } from "@/modules/runtime/service";

interface PlayPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ embed?: string }>;
}

async function entryFor(slug: string) {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(accessCookieName(slug))?.value ?? null;
  return getPlayEntry(slug, accessToken);
}

export async function generateMetadata({
  params,
}: PlayPageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = await entryFor(slug);
  if (entry.status === "ok") {
    return {
      title: `${entry.intro.title} — QuestForge`,
      ...(entry.intro.description
        ? { description: entry.intro.description }
        : {}),
    };
  }
  if (entry.status === "locked" || entry.status === "unavailable") {
    return { title: `${entry.title} — QuestForge` };
  }
  return { title: "Game not found — QuestForge" };
}

function UnavailableScreen({
  title,
  reason,
}: {
  title: string;
  reason: "not-yet" | "expired";
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <div className="max-w-md space-y-2 rounded-2xl border bg-background p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">
          {reason === "not-yet"
            ? "This game hasn't opened yet. Please come back later."
            : "This game is no longer accepting new sessions."}
        </p>
      </div>
    </main>
  );
}

export default async function PlayPage({ params, searchParams }: PlayPageProps) {
  const { slug } = await params;
  const { embed } = await searchParams;
  const entry = await entryFor(slug);

  if (entry.status === "missing") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
        <div className="max-w-md space-y-2 rounded-2xl border bg-background p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold">This game isn&apos;t available</h1>
          <p className="text-sm text-muted-foreground">
            It may have been unpublished or the link may be incorrect. Ask the
            person who shared it for a new link.
          </p>
        </div>
      </main>
    );
  }
  if (entry.status === "unavailable") {
    return <UnavailableScreen title={entry.title} reason={entry.reason} />;
  }
  if (entry.status === "locked") {
    return <AccessGate slug={slug} title={entry.title} mode={entry.mode} />;
  }

  const intro = entry.intro;
  const theme = buildRuntimeTheme(intro.themeKey, intro.themeConfig);

  return (
    <PlayerShell
      mode="live"
      slug={slug}
      intro={{
        title: intro.title,
        description: intro.description,
        subject: intro.subject,
        audience: intro.audience,
        totals: intro.totals,
      }}
      theme={theme}
      mechanics={intro.mechanics}
      embed={embed === "1"}
    />
  );
}
