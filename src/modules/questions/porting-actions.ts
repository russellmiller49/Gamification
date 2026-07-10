"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { toActionError } from "@/lib/action-result";
import { prisma } from "@/lib/prisma";
import { requireCreator } from "@/modules/auth/guards";
import { writeAuditLog } from "@/modules/games/service";
import {
  parseCsvImport,
  parseJsonImport,
  type ImportRowError,
} from "@/modules/questions/porting";
import {
  buildContentFromAuthor,
  buildQuestionSnapshot,
  getOwnedBank,
  questionContentHash,
} from "@/modules/questions/service";
import type { Prisma } from "@/generated/prisma/client";

const MAX_IMPORT_BYTES = 1024 * 1024; // 1 MB

export type ImportResult =
  | { ok: true; imported: number }
  | { ok: false; error: string; rowErrors?: ImportRowError[] };

const importMetaSchema = z.object({
  bankId: z.cuid(),
});

/**
 * All-or-nothing import: either every row validates and every question is
 * created in one transaction, or nothing is written and the row errors come
 * back for fixing.
 */
export async function importQuestionsAction(
  formData: FormData,
): Promise<ImportResult> {
  try {
    const { creatorId } = await requireCreator();
    const meta = importMetaSchema.parse({ bankId: formData.get("bankId") });
    await getOwnedBank(creatorId, meta.bankId);

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return { ok: false, error: "No file provided" };
    }
    if (file.size > MAX_IMPORT_BYTES) {
      return { ok: false, error: "Import files are limited to 1 MB" };
    }

    const text = await file.text();
    const isJson =
      file.name.toLowerCase().endsWith(".json") ||
      text.trimStart().startsWith("{");
    const parsed = isJson ? parseJsonImport(text) : parseCsvImport(text);

    if (!parsed.ok) {
      return {
        ok: false,
        error: "The file has problems — nothing was imported.",
        rowErrors: parsed.errors.slice(0, 25),
      };
    }

    await prisma.$transaction(async (tx) => {
      for (const question of parsed.questions) {
        const content = buildContentFromAuthor(question.typePayload);
        const snapshot = buildQuestionSnapshot({
          type: content.kind,
          stem: question.stem,
          explanation:
            question.explanation.length > 0 ? question.explanation : null,
          hint: question.hint.length > 0 ? question.hint : null,
          difficulty: question.difficulty,
          points: question.points,
          image: null,
          content,
        });
        await tx.question.create({
          data: {
            creatorId,
            bankId: meta.bankId,
            type: snapshot.type,
            stem: snapshot.stem,
            explanation: snapshot.explanation,
            hint: snapshot.hint,
            difficulty: snapshot.difficulty,
            points: snapshot.points,
            tags: question.tags,
            content: snapshot.content as unknown as Prisma.InputJsonValue,
            image: snapshot.image as unknown as Prisma.InputJsonValue,
            status: "READY",
            contentHash: questionContentHash(snapshot),
          },
        });
      }
      await writeAuditLog(
        tx,
        creatorId,
        "bank.import",
        "QuestionBank",
        meta.bankId,
        { count: parsed.questions.length },
      );
    });

    revalidatePath(`/banks/${meta.bankId}`);
    revalidatePath("/banks");
    return { ok: true, imported: parsed.questions.length };
  } catch (error) {
    return toActionError(error);
  }
}
