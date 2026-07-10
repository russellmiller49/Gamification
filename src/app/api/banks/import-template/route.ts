import { NextResponse, type NextRequest } from "next/server";

import { buildCsvTemplate, buildJsonTemplate } from "@/modules/questions/porting";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const format = request.nextUrl.searchParams.get("format");
  if (format === "csv") {
    return new NextResponse(buildCsvTemplate(), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="questforge-template.csv"',
      },
    });
  }
  return new NextResponse(buildJsonTemplate(), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="questforge-template.json"',
    },
  });
}
