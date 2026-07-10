import { conflict } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/modules/games/service";
import { getOwnedBank } from "@/modules/questions/service";
import type { QuestionTypeKey } from "@/modules/questions/content-schemas";

export interface BankListItem {
  id: string;
  name: string;
  description: string;
  questionCount: number;
  updatedAt: Date;
}

export async function listBanks(creatorId: string): Promise<BankListItem[]> {
  const banks = await prisma.questionBank.findMany({
    where: { creatorId },
    orderBy: { updatedAt: "desc" },
    include: {
      _count: { select: { questions: { where: { deletedAt: null } } } },
    },
  });
  return banks.map((bank) => ({
    id: bank.id,
    name: bank.name,
    description: bank.description,
    questionCount: bank._count.questions,
    updatedAt: bank.updatedAt,
  }));
}

export async function createBank(
  creatorId: string,
  input: { name: string; description: string },
) {
  const existing = await prisma.questionBank.findUnique({
    where: { creatorId_name: { creatorId, name: input.name } },
    select: { id: true },
  });
  if (existing) {
    throw conflict("CONFLICT", `A bank named "${input.name}" already exists`);
  }
  const bank = await prisma.questionBank.create({
    data: { creatorId, name: input.name, description: input.description },
  });
  await writeAuditLog(prisma, creatorId, "bank.create", "QuestionBank", bank.id);
  return bank;
}

export interface BankQuestionFilters {
  search?: string | undefined;
  type?: QuestionTypeKey | undefined;
  difficulty?: number | undefined;
  includeArchived?: boolean | undefined;
}

export async function listBankQuestions(
  creatorId: string,
  bankId: string,
  filters: BankQuestionFilters = {},
) {
  await getOwnedBank(creatorId, bankId);

  const questions = await prisma.question.findMany({
    where: {
      bankId,
      ...(filters.includeArchived ? {} : { deletedAt: null }),
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.difficulty ? { difficulty: filters.difficulty } : {}),
      ...(filters.search
        ? { stem: { contains: filters.search, mode: "insensitive" } }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
    include: {
      activities: {
        select: { quest: { select: { chapter: { select: { gameId: true } } } } },
      },
    },
  });

  return questions.map((question) => {
    const gameIds = new Set(
      question.activities.map((activity) => activity.quest.chapter.gameId),
    );
    const { activities, ...rest } = question;
    void activities;
    return { ...rest, usedInGames: gameIds.size };
  });
}

/** Non-archived questions available to attach to a game (not already in it). */
export async function listAttachableQuestions(
  creatorId: string,
  gameId: string,
) {
  return prisma.question.findMany({
    where: {
      creatorId,
      deletedAt: null,
      activities: { none: { quest: { chapter: { gameId } } } },
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
    select: {
      id: true,
      type: true,
      stem: true,
      difficulty: true,
      points: true,
      bank: { select: { name: true } },
    },
  });
}
