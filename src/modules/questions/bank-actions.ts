"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { toActionError, type ActionResult } from "@/lib/action-result";
import { requireCreator } from "@/modules/auth/guards";
import {
  createBank,
  listAttachableQuestions,
} from "@/modules/questions/bank-service";
import type { QuestionTypeKey } from "@/modules/questions/content-schemas";

const createBankSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  description: z.string().trim().max(500).default(""),
});

export async function createBankAction(
  input: unknown,
): Promise<ActionResult<{ bankId: string }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = createBankSchema.parse(input);
    const bank = await createBank(creatorId, parsed);
    revalidatePath("/banks");
    return { ok: true, data: { bankId: bank.id } };
  } catch (error) {
    return toActionError(error);
  }
}

const attachableSchema = z.object({ gameId: z.cuid() });

export interface AttachableQuestion {
  id: string;
  type: QuestionTypeKey;
  stem: string;
  difficulty: number;
  points: number;
  bankName: string;
}

export async function listAttachableQuestionsAction(
  input: unknown,
): Promise<ActionResult<{ questions: AttachableQuestion[] }>> {
  try {
    const { creatorId } = await requireCreator();
    const parsed = attachableSchema.parse(input);
    const questions = await listAttachableQuestions(creatorId, parsed.gameId);
    return {
      ok: true,
      data: {
        questions: questions.map((question) => ({
          id: question.id,
          type: question.type as QuestionTypeKey,
          stem: question.stem,
          difficulty: question.difficulty,
          points: question.points,
          bankName: question.bank.name,
        })),
      },
    };
  } catch (error) {
    return toActionError(error);
  }
}
