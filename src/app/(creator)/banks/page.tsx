import type { Metadata } from "next";
import Link from "next/link";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireCreatorPage } from "@/modules/auth/guards";
import { listBanks } from "@/modules/questions/bank-service";
import { CreateBankDialog } from "@/modules/questions/components/CreateBankDialog";

export const metadata: Metadata = {
  title: "Question banks — QuestForge",
};

export default async function BanksPage() {
  const { creatorId } = await requireCreatorPage();
  const banks = await listBanks(creatorId);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Question banks</h1>
          <p className="text-sm text-muted-foreground">
            Reusable questions, organized by subject. Import, export, and share
            questions across games.
          </p>
        </div>
        <CreateBankDialog />
      </div>

      {banks.length === 0 ? (
        <Card className="py-16 text-center">
          <CardTitle>No banks yet</CardTitle>
          <CardDescription>
            Questions created inside games land in a Default Bank
            automatically.
          </CardDescription>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {banks.map((bank) => (
            <Link
              key={bank.id}
              href={`/banks/${bank.id}`}
              className="rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <Card className="h-full transition-colors hover:bg-muted/50">
                <CardHeader>
                  <CardTitle className="text-lg">{bank.name}</CardTitle>
                  {bank.description ? (
                    <CardDescription>{bank.description}</CardDescription>
                  ) : null}
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">
                  {bank.questionCount}{" "}
                  {bank.questionCount === 1 ? "question" : "questions"} ·
                  updated {bank.updatedAt.toLocaleDateString()}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
