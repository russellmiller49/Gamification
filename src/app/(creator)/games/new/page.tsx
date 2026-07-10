import type { Metadata } from "next";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireCreatorPage } from "@/modules/auth/guards";
import { GameForm } from "@/modules/games/components/GameForm";

export const metadata: Metadata = {
  title: "New game — QuestForge",
};

export default async function NewGamePage() {
  await requireCreatorPage();

  return (
    <div className="mx-auto max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle>Create a new game</CardTitle>
          <CardDescription>
            Start with the basics — you can change everything later, and the
            game stays a private draft until you publish it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <GameForm mode="create" />
        </CardContent>
      </Card>
    </div>
  );
}
