import { NextResponse, type NextRequest } from "next/server";

import { prisma } from "@/lib/prisma";
import { requireCreator } from "@/modules/auth/guards";
import {
  questionsToCsv,
  questionsToJson,
  toExportable,
} from "@/modules/questions/porting";
import { getOwnedBank } from "@/modules/questions/service";
import { toErrorResponse } from "@/modules/runtime/http";

function fileSafe(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60) || "bank";
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ bankId: string }> },
): Promise<NextResponse> {
  try {
    const { creatorId } = await requireCreator();
    const { bankId } = await context.params;
    const bank = await getOwnedBank(creatorId, bankId);

    const format =
      request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "json";

    const questions = await prisma.question.findMany({
      where: { bankId, deletedAt: null },
      orderBy: { createdAt: "asc" },
    });
    const exportable = questions
      .map((question) => toExportable(question))
      .filter((question) => question !== null);

    if (format === "csv") {
      const { csv, skipped } = questionsToCsv(exportable);
      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${fileSafe(bank.name)}.csv"`,
          ...(skipped > 0 ? { "X-Skipped-Questions": String(skipped) } : {}),
        },
      });
    }

    return new NextResponse(questionsToJson(exportable), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileSafe(bank.name)}.json"`,
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
