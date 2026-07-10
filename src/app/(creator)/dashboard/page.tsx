import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LinkButton } from "@/components/ui/link-button";
import { requireCreatorPage } from "@/modules/auth/guards";
import { listGames } from "@/modules/games/service";

export const metadata: Metadata = {
  title: "Dashboard — QuestForge",
};

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline"> = {
  PUBLISHED: "default",
  DRAFT: "secondary",
  ARCHIVED: "outline",
};

export default async function DashboardPage() {
  const { creatorId } = await requireCreatorPage();
  const games = await listGames(creatorId);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Your games</h1>
          <p className="text-sm text-muted-foreground">
            Create, edit, and publish educational games.
          </p>
        </div>
        <LinkButton href="/games/new">New game</LinkButton>
      </div>

      {games.length === 0 ? (
        <Card className="flex flex-col items-center gap-4 py-16 text-center">
          <CardTitle>Create your first game</CardTitle>
          <CardDescription className="max-w-md">
            A game bundles questions into quests and chapters, then publishes
            to a shareable link learners can open in any browser.
          </CardDescription>
          <LinkButton href="/games/new">New game</LinkButton>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {games.map((game) => (
            <Card key={game.id} className="flex flex-col">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-lg">{game.title}</CardTitle>
                  <Badge variant={STATUS_VARIANT[game.status] ?? "outline"}>
                    {game.status.toLowerCase()}
                  </Badge>
                </div>
                <CardDescription>
                  {game.subject} · {game.audience}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1 text-sm text-muted-foreground">
                <p>
                  {game.questionCount}{" "}
                  {game.questionCount === 1 ? "question" : "questions"} ·{" "}
                  {game.sessionCount}{" "}
                  {game.sessionCount === 1 ? "session" : "sessions"}
                </p>
                <p className="mt-1">
                  Updated {game.updatedAt.toLocaleDateString()}
                </p>
              </CardContent>
              <CardFooter className="flex gap-2">
                <LinkButton size="sm" href={`/games/${game.id}`}>
                  Open builder
                </LinkButton>
                <LinkButton
                  size="sm"
                  variant="outline"
                  href={`/games/${game.id}/results`}
                >
                  Results
                </LinkButton>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
