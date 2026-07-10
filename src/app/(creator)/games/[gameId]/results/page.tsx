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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { isAppError } from "@/lib/errors";
import { getGameResultsSummary } from "@/modules/analytics/service";
import { requireCreatorPage } from "@/modules/auth/guards";
import { getOwnedGame } from "@/modules/games/service";

export const metadata: Metadata = {
  title: "Results — QuestForge",
};

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export default async function ResultsPage({
  params,
}: {
  params: Promise<{ gameId: string }>;
}) {
  const { gameId } = await params;
  const { creatorId } = await requireCreatorPage();

  let game;
  try {
    game = await getOwnedGame(creatorId, gameId);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") {
      nextNotFound();
    }
    throw error;
  }

  const summary = await getGameResultsSummary(creatorId, gameId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Results — {game.title}
          </h1>
          <p className="text-sm text-muted-foreground">
            Learner sessions and per-question performance.
          </p>
        </div>
        <LinkButton variant="outline" href={`/games/${gameId}`}>
          Back to builder
        </LinkButton>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardDescription>Sessions</CardDescription>
            <CardTitle className="text-3xl">{summary.sessionCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Completed</CardDescription>
            <CardTitle className="text-3xl">{summary.completedCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Completion rate</CardDescription>
            <CardTitle className="text-3xl">
              {summary.sessionCount > 0 ? percent(summary.completionRate) : "—"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Average score (completed)</CardDescription>
            <CardTitle className="text-3xl">
              {summary.averageScore === null
                ? "—"
                : Math.round(summary.averageScore)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Question performance</CardTitle>
          <CardDescription>
            Sorted with the most-missed questions first. Responses always count
            against the exact question version the learner saw.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {summary.questionStats.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No responses yet. Share the game link to collect results.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Question</TableHead>
                  <TableHead className="text-right">Attempts</TableHead>
                  <TableHead className="text-right">Correct</TableHead>
                  <TableHead className="text-right">Correct rate</TableHead>
                  <TableHead className="text-right">Hints used</TableHead>
                  <TableHead>Most common wrong answer</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.questionStats.map((stats) => (
                  <TableRow key={stats.questionVersionId}>
                    <TableCell className="max-w-md">
                      <span className="line-clamp-2">{stats.stem}</span>
                      <span className="text-xs text-muted-foreground">
                        v{stats.versionNumber}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      {stats.attempts}
                    </TableCell>
                    <TableCell className="text-right">{stats.correct}</TableCell>
                    <TableCell className="text-right">
                      {percent(stats.correctRate)}
                    </TableCell>
                    <TableCell className="text-right">{stats.hintUses}</TableCell>
                    <TableCell className="max-w-xs">
                      <span className="line-clamp-1 text-muted-foreground">
                        {stats.topDistractor ?? "—"}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent sessions</CardTitle>
          <CardDescription>Up to the 25 most recent sessions.</CardDescription>
        </CardHeader>
        <CardContent>
          {summary.recentSessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No sessions yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Learner</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Score</TableHead>
                  <TableHead className="text-right">Progress</TableHead>
                  <TableHead>Started</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.recentSessions.map((session) => (
                  <TableRow key={session.id}>
                    <TableCell>{session.displayName ?? "Anonymous"}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          session.status === "COMPLETED"
                            ? "default"
                            : "secondary"
                        }
                      >
                        {session.status.toLowerCase()}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">{session.score}</TableCell>
                    <TableCell className="text-right">
                      {session.answeredCount}/{session.totalActivities}
                    </TableCell>
                    <TableCell>{session.startedAt.toLocaleString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
