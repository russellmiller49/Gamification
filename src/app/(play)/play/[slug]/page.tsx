import type { Metadata } from "next";

import { buildRuntimeTheme } from "@/modules/games/themes";
import { PlayerShell } from "@/modules/runtime/components/PlayerShell";
import { getPublishedGameIntro } from "@/modules/runtime/service";

interface PlayPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ embed?: string }>;
}

export async function generateMetadata({
  params,
}: PlayPageProps): Promise<Metadata> {
  const { slug } = await params;
  const intro = await getPublishedGameIntro(slug);
  return {
    title: intro ? `${intro.title} — QuestForge` : "Game not found — QuestForge",
    ...(intro?.description ? { description: intro.description } : {}),
  };
}

export default async function PlayPage({ params, searchParams }: PlayPageProps) {
  const { slug } = await params;
  const { embed } = await searchParams;
  const intro = await getPublishedGameIntro(slug);

  if (!intro) {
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
