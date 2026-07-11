import type { Metadata } from "next";
import { notFound as nextNotFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isAppError } from "@/lib/errors";
import { requireCreatorPage } from "@/modules/auth/guards";
import { GameForm } from "@/modules/games/components/GameForm";
import { getGameWithStructure } from "@/modules/games/service";
import {
  parseMapConfig,
  parseMechanics,
  parseThemeConfig,
} from "@/modules/games/customization";
import { parseEncounterConfig } from "@/modules/games/encounter";
import { parseVideoConfig } from "@/modules/games/video";
import {
  BuilderWorkspace,
  type OutlineChapterData,
} from "@/modules/games/components/BuilderOutline";
import { AccessPanel } from "@/modules/games/components/AccessPanel";
import { CustomizePanel } from "@/modules/games/components/CustomizePanel";
import { playUrlFor, listGameVersions } from "@/modules/publishing/service";
import { PublishPanel } from "@/modules/publishing/components/PublishPanel";
import type { EditorQuestion } from "@/modules/questions/components/QuestionEditorDialog";
import {
  questionContentSchema,
  questionImageSchema,
  questionAudioSchema,
  type QuestionTypeKey,
} from "@/modules/questions/content-schemas";

export const metadata: Metadata = {
  title: "Game builder — QuestForge",
};

export default async function GameBuilderPage({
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

  const versions = await listGameVersions(creatorId, gameId);

  const outline: OutlineChapterData[] = game.chapters.map((chapter) => ({
    id: chapter.id,
    title: chapter.title,
    description: chapter.description,
    quests: chapter.quests.map((quest) => ({
      id: quest.id,
      chapterId: chapter.id,
      title: quest.title,
      description: quest.description,
      xpReward: quest.xpReward,
      encounterConfig: parseEncounterConfig(quest.encounterConfig),
      videoConfig: parseVideoConfig(quest.videoConfig),
      questions: quest.activities.flatMap((activity) => {
        const question = activity.question;
        if (!question || question.deletedAt) {
          return [];
        }
        const content = questionContentSchema.safeParse(question.content);
        if (!content.success) {
          return [];
        }
        const image = questionImageSchema.safeParse(question.image);
        const audio = questionAudioSchema.safeParse(question.audio);
        const editorQuestion: EditorQuestion = {
          id: question.id,
          type: question.type as QuestionTypeKey,
          stem: question.stem,
          explanation: question.explanation,
          hint: question.hint,
          difficulty: question.difficulty,
          points: question.points,
          tags: question.tags,
          image: image.success ? image.data : null,
          audio: audio.success ? audio.data : null,
          content: content.data,
        };
        return [{ activityId: activity.id, question: editorQuestion }];
      }),
    })),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <h1 className="truncate text-2xl font-bold tracking-tight">
              {game.title}
            </h1>
            <Badge
              variant={game.status === "PUBLISHED" ? "default" : "secondary"}
            >
              {game.status.toLowerCase()}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {game.subject} · {game.audience}
          </p>
        </div>
        <div className="flex gap-2">
          <LinkButton variant="outline" href={`/preview/${game.id}`}>
            Preview
          </LinkButton>
          <LinkButton variant="outline" href={`/games/${game.id}/results`}>
            Results
          </LinkButton>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <BuilderWorkspace gameId={game.id} chapters={outline} />
        </div>
        <div className="space-y-6">
          <PublishPanel
            gameId={game.id}
            gameTitle={game.title}
            status={game.status}
            playUrl={playUrlFor(game.slug)}
            versions={versions}
          />
          <AccessPanel
            gameId={game.id}
            accessMode={game.accessMode}
            hasPassword={game.accessPasswordHash !== null}
            accessCode={game.accessCode}
            availableFrom={game.availableFrom?.toISOString() ?? null}
            availableUntil={game.availableUntil?.toISOString() ?? null}
            embedAllowedOrigins={game.embedAllowedOrigins}
          />
          <Card>
            <CardHeader>
              <CardTitle>Game settings</CardTitle>
              <CardDescription>
                Title, subject, audience, and theme.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <GameForm
                mode="edit"
                gameId={game.id}
                defaultValues={{
                  title: game.title,
                  subject: game.subject,
                  audience: game.audience,
                  description: game.description,
                  themeKey: game.themeKey,
                }}
              />
            </CardContent>
          </Card>
          <CustomizePanel
            gameId={game.id}
            themeKey={game.themeKey}
            themeConfig={parseThemeConfig(game.themeConfig)}
            mechanics={parseMechanics(game.mechanics)}
            mapConfig={parseMapConfig(game.mapConfig)}
            quests={outline.flatMap((chapter) =>
              chapter.quests.map((quest) => ({
                id: quest.id,
                title: quest.title,
              })),
            )}
          />
        </div>
      </div>
    </div>
  );
}
