import type { Metadata } from "next";
import Link from "next/link";
import { notFound as nextNotFound } from "next/navigation";

import { isAppError } from "@/lib/errors";
import { requireCreatorPage } from "@/modules/auth/guards";
import { getGameWithStructure } from "@/modules/games/service";
import { buildRuntimeTheme } from "@/modules/games/themes";
import { resolvePlayerImageUrls } from "@/modules/media/service";
import { compileGameDefinition } from "@/modules/publishing/compiler";
import { toPlayerView } from "@/modules/runtime/player-view";
import { validateGameForPublish } from "@/modules/publishing/validation";
import type { QuestionSnapshot } from "@/modules/questions/content-schemas";
import {
  buildQuestionSnapshot,
} from "@/modules/questions/service";
import { PlayerShell } from "@/modules/runtime/components/PlayerShell";

export const metadata: Metadata = {
  title: "Preview — QuestForge",
};

export default async function PreviewPage({
  params,
}: {
  params: Promise<{ gameId: string }>;
}) {
  const { gameId } = await params;
  const { creatorId } = await requireCreatorPage();

  let game;
  try {
    game = await getGameWithStructure(creatorId, gameId);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") {
      nextNotFound();
    }
    throw error;
  }

  const issues = validateGameForPublish(game);
  if (issues.length > 0) {
    return (
      <main className="mx-auto max-w-xl space-y-4 p-8">
        <h1 className="text-xl font-semibold">
          Fix these before previewing
        </h1>
        <ul className="list-inside list-disc space-y-1 text-sm text-muted-foreground">
          {issues.map((issue, index) => (
            <li key={`${issue.path}-${index}`}>{issue.message}</li>
          ))}
        </ul>
        <Link
          href={`/games/${gameId}`}
          className="inline-block text-sm font-medium underline underline-offset-4"
        >
          ← Back to builder
        </Link>
      </main>
    );
  }

  // Ephemeral in-memory compile of the DRAFT — no QuestionVersions are cut.
  const questionVersions = new Map<
    string,
    { questionVersionId: string; versionNumber: number; snapshot: QuestionSnapshot }
  >();
  for (const chapter of game.chapters) {
    for (const quest of chapter.quests) {
      for (const activity of quest.activities) {
        const question = activity.question;
        if (!question || questionVersions.has(question.id)) {
          continue;
        }
        questionVersions.set(question.id, {
          questionVersionId: `preview-${question.id}`,
          versionNumber: Math.max(1, question.latestVersionNumber),
          snapshot: buildQuestionSnapshot({
            type: question.type,
            stem: question.stem,
            explanation: question.explanation,
            difficulty: question.difficulty,
            points: question.points,
            content: question.content,
          }),
        });
      }
    }
  }

  const definition = compileGameDefinition({
    game: {
      id: game.id,
      title: game.title,
      slug: game.slug,
      subject: game.subject,
      audience: game.audience,
      description: game.description,
      themeKey: game.themeKey,
      themeConfig: game.themeConfig,
      mapConfig: game.mapConfig,
      mechanics: game.mechanics,
    },
    chapters: game.chapters,
    questionVersions,
  });

  const theme = buildRuntimeTheme(
    definition.game.themeKey,
    definition.game.themeConfig,
  );
  const previewView = await resolvePlayerImageUrls(
    toPlayerView(definition, "preview"),
  );

  return (
    <div className="space-y-0">
      <div className="border-b bg-background px-4 py-2">
        <Link
          href={`/games/${gameId}`}
          className="text-sm font-medium underline underline-offset-4"
        >
          ← Back to builder
        </Link>
      </div>
      <PlayerShell
        mode="preview"
        slug={game.id}
        intro={{
          title: definition.game.title,
          description: definition.game.description,
          subject: definition.game.subject,
          audience: definition.game.audience,
          totals: definition.totals,
        }}
        theme={theme}
        mechanics={definition.game.mechanics}
        previewDefinition={definition}
        previewView={previewView}
      />
    </div>
  );
}
