import Papa from "papaparse";
import { z } from "zod";

import {
  QUESTION_TYPES,
  questionContentSchema,
  type QuestionContent,
} from "@/modules/questions/content-schemas";
import { draftFromContent, draftToAuthorPayload } from "@/modules/questions/drafts";
import { authorContentSchema, type AuthorContent } from "@/modules/questions/schemas";

/**
 * Import/export of question banks.
 * - JSON: full fidelity, every type. The canonical interchange format.
 * - CSV: the five "flat" types (single/multi choice, true/false, numeric,
 *   short text). Ordering/matching don't flatten into columns — JSON only.
 *
 * Everything here is pure (string/rows in, payloads/errors out) so the
 * format logic is unit-testable without a database.
 */

export interface PortableQuestion {
  stem: string;
  explanation: string;
  hint: string;
  difficulty: number;
  points: number;
  tags: string[];
  typePayload: AuthorContent;
}

export interface ImportRowError {
  row: number;
  message: string;
}

export type ParseImportResult =
  | { ok: true; questions: PortableQuestion[] }
  | { ok: false; errors: ImportRowError[] };

const MAX_IMPORT_ROWS = 500;

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

interface ExportableQuestion {
  stem: string;
  explanation: string | null;
  hint: string | null;
  difficulty: number;
  points: number;
  tags: string[];
  content: QuestionContent;
}

/** Stored content → portable author payload (ids stripped/regenerated on import). */
function contentToAuthorPayload(content: QuestionContent): unknown {
  return draftToAuthorPayload(draftFromContent(content));
}

export function questionsToJson(questions: ExportableQuestion[]): string {
  return JSON.stringify(
    {
      format: "questforge-questions",
      version: 1,
      questions: questions.map((question) => ({
        stem: question.stem,
        explanation: question.explanation ?? "",
        hint: question.hint ?? "",
        difficulty: question.difficulty,
        points: question.points,
        tags: question.tags,
        typePayload: contentToAuthorPayload(question.content),
      })),
    },
    null,
    2,
  );
}

export const CSV_COLUMNS = [
  "type",
  "stem",
  "explanation",
  "difficulty",
  "points",
  "options",
  "correct",
  "tolerance",
  "tolerance_type",
  "unit",
  "flags",
] as const;

const CSV_TYPES = new Set([
  "MCQ_SINGLE",
  "MCQ_MULTI",
  "TRUE_FALSE",
  "NUMERIC",
  "SHORT_TEXT",
]);

export function questionsToCsv(questions: ExportableQuestion[]): {
  csv: string;
  skipped: number;
} {
  const rows: Record<string, string>[] = [];
  let skipped = 0;

  for (const question of questions) {
    const content = question.content;
    if (!CSV_TYPES.has(content.kind)) {
      skipped += 1;
      continue;
    }
    const row: Record<string, string> = {
      type: content.kind,
      stem: question.stem,
      explanation: question.explanation ?? "",
      difficulty: String(question.difficulty),
      points: String(question.points),
      options: "",
      correct: "",
      tolerance: "",
      tolerance_type: "",
      unit: "",
      flags: "",
    };
    switch (content.kind) {
      case "MCQ_SINGLE": {
        row.options = content.options.map((o) => o.text).join("|");
        const index = content.options.findIndex(
          (o) => o.id === content.correctOptionId,
        );
        row.correct = String(index + 1);
        if (!content.shuffleOptions) {
          row.flags = "no_shuffle";
        }
        break;
      }
      case "MCQ_MULTI": {
        row.options = content.options.map((o) => o.text).join("|");
        row.correct = content.options
          .map((option, index) =>
            content.correctOptionIds.includes(option.id) ? index + 1 : null,
          )
          .filter((v): v is number => v !== null)
          .join("|");
        const flags: string[] = [];
        if (!content.shuffleOptions) flags.push("no_shuffle");
        if (content.partialCredit) flags.push("partial_credit");
        row.flags = flags.join(",");
        break;
      }
      case "TRUE_FALSE": {
        row.options = `${content.trueLabel}|${content.falseLabel}`;
        row.correct = content.correctValue ? "true" : "false";
        break;
      }
      case "NUMERIC": {
        row.correct = String(content.correctValue);
        row.tolerance = String(content.tolerance);
        row.tolerance_type = content.toleranceType;
        row.unit = content.unitLabel;
        break;
      }
      case "SHORT_TEXT": {
        row.correct = content.acceptedAnswers.join("|");
        if (content.caseSensitive) {
          row.flags = "case_sensitive";
        }
        break;
      }
      default:
        break;
    }
    rows.push(row);
  }

  return {
    csv: Papa.unparse({ fields: [...CSV_COLUMNS], data: rows.map((row) => CSV_COLUMNS.map((c) => row[c] ?? "")) }),
    skipped,
  };
}

// ---------------------------------------------------------------------------
// Import — JSON
// ---------------------------------------------------------------------------

const portableQuestionSchema = z.object({
  stem: z.string().trim().min(1, "stem is required").max(2000),
  explanation: z.string().trim().max(2000).default(""),
  hint: z.string().trim().max(500).default(""),
  difficulty: z.number().int().min(1).max(5).default(2),
  points: z.number().int().min(1).max(1000).default(10),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  typePayload: authorContentSchema,
});

const jsonImportSchema = z.object({
  format: z.literal("questforge-questions"),
  version: z.literal(1),
  questions: z.array(z.unknown()).min(1).max(MAX_IMPORT_ROWS),
});

export function parseJsonImport(text: string): ParseImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: [{ row: 0, message: "Not valid JSON" }] };
  }

  const envelope = jsonImportSchema.safeParse(raw);
  if (!envelope.success) {
    return {
      ok: false,
      errors: [
        {
          row: 0,
          message:
            'Expected { "format": "questforge-questions", "version": 1, "questions": [...] } with 1-500 questions',
        },
      ],
    };
  }

  const questions: PortableQuestion[] = [];
  const errors: ImportRowError[] = [];
  envelope.data.questions.forEach((entry, index) => {
    const parsed = portableQuestionSchema.safeParse(entry);
    if (!parsed.success) {
      errors.push({
        row: index + 1,
        message: parsed.error.issues
          .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
          .join("; "),
      });
      return;
    }
    questions.push(parsed.data);
  });

  return errors.length > 0 ? { ok: false, errors } : { ok: true, questions };
}

// ---------------------------------------------------------------------------
// Import — CSV
// ---------------------------------------------------------------------------

function splitPipe(value: string): string[] {
  return value
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function csvRowToPayload(
  row: Record<string, string>,
): { payload: unknown } | { error: string } {
  const type = row.type?.trim().toUpperCase() ?? "";
  if (!CSV_TYPES.has(type)) {
    return {
      error: `Unknown or unsupported type "${row.type}". CSV supports: ${[...CSV_TYPES].join(", ")}. Use JSON for ordering/matching.`,
    };
  }
  const options = splitPipe(row.options ?? "");
  const correct = (row.correct ?? "").trim();
  const flags = new Set(splitPipe((row.flags ?? "").replace(/,/g, "|")));

  switch (type) {
    case "MCQ_SINGLE": {
      const index = Number(correct);
      if (!Number.isInteger(index) || index < 1 || index > options.length) {
        return {
          error: `"correct" must be a 1-based option number between 1 and ${options.length}`,
        };
      }
      return {
        payload: {
          kind: "MCQ_SINGLE",
          options: options.map((text) => ({ text })),
          correctIndex: index - 1,
          shuffleOptions: !flags.has("no_shuffle"),
        },
      };
    }
    case "MCQ_MULTI": {
      const indexes = splitPipe(correct).map(Number);
      if (
        indexes.length === 0 ||
        indexes.some(
          (index) => !Number.isInteger(index) || index < 1 || index > options.length,
        )
      ) {
        return {
          error: `"correct" must be 1-based option numbers separated by | (e.g. "1|3")`,
        };
      }
      return {
        payload: {
          kind: "MCQ_MULTI",
          options: options.map((text) => ({ text })),
          correctIndexes: indexes.map((index) => index - 1),
          shuffleOptions: !flags.has("no_shuffle"),
          partialCredit: flags.has("partial_credit"),
        },
      };
    }
    case "TRUE_FALSE": {
      if (correct !== "true" && correct !== "false") {
        return { error: `"correct" must be "true" or "false"` };
      }
      return {
        payload: {
          kind: "TRUE_FALSE",
          correctValue: correct === "true",
          trueLabel: options[0] ?? "True",
          falseLabel: options[1] ?? "False",
        },
      };
    }
    case "NUMERIC": {
      const value = Number(correct.replace(",", "."));
      if (!Number.isFinite(value)) {
        return { error: `"correct" must be a number` };
      }
      const tolerance = Number((row.tolerance ?? "0").replace(",", ".") || "0");
      const toleranceType =
        (row.tolerance_type ?? "").trim() === "percent" ? "percent" : "absolute";
      if (!Number.isFinite(tolerance) || tolerance < 0) {
        return { error: `"tolerance" must be a non-negative number` };
      }
      return {
        payload: {
          kind: "NUMERIC",
          correctValue: value,
          tolerance,
          toleranceType,
          unitLabel: (row.unit ?? "").trim(),
        },
      };
    }
    case "SHORT_TEXT": {
      const answers = splitPipe(correct);
      if (answers.length === 0) {
        return {
          error: `"correct" must list accepted answers separated by | (e.g. "H2O|water")`,
        };
      }
      return {
        payload: {
          kind: "SHORT_TEXT",
          acceptedAnswers: answers,
          caseSensitive: flags.has("case_sensitive"),
        },
      };
    }
    default:
      return { error: "Unsupported type" };
  }
}

export function parseCsvImport(text: string): ParseImportResult {
  const parsed = Papa.parse<Record<string, string>>(text.trim(), {
    header: true,
    skipEmptyLines: true,
  });
  if (parsed.errors.length > 0) {
    return {
      ok: false,
      errors: parsed.errors
        .slice(0, 10)
        .map((error) => ({ row: (error.row ?? 0) + 1, message: error.message })),
    };
  }
  if (parsed.data.length === 0) {
    return { ok: false, errors: [{ row: 0, message: "The CSV has no data rows" }] };
  }
  if (parsed.data.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      errors: [{ row: 0, message: `At most ${MAX_IMPORT_ROWS} rows per import` }],
    };
  }

  const questions: PortableQuestion[] = [];
  const errors: ImportRowError[] = [];

  parsed.data.forEach((row, index) => {
    const rowNumber = index + 2; // 1-based + header row
    const converted = csvRowToPayload(row);
    if ("error" in converted) {
      errors.push({ row: rowNumber, message: converted.error });
      return;
    }
    const candidate = portableQuestionSchema.safeParse({
      stem: row.stem ?? "",
      explanation: row.explanation ?? "",
      difficulty: row.difficulty ? Number(row.difficulty) : 2,
      points: row.points ? Number(row.points) : 10,
      tags: [],
      typePayload: converted.payload,
    });
    if (!candidate.success) {
      errors.push({
        row: rowNumber,
        message: candidate.error.issues
          .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
          .join("; "),
      });
      return;
    }
    questions.push(candidate.data);
  });

  return errors.length > 0 ? { ok: false, errors } : { ok: true, questions };
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export function buildCsvTemplate(): string {
  const rows = [
    {
      type: "MCQ_SINGLE",
      stem: "What is 2 + 2?",
      explanation: "Basic addition.",
      difficulty: "1",
      points: "10",
      options: "3|4|5",
      correct: "2",
      tolerance: "",
      tolerance_type: "",
      unit: "",
      flags: "",
    },
    {
      type: "MCQ_MULTI",
      stem: "Which numbers are even?",
      explanation: "",
      difficulty: "2",
      points: "10",
      options: "1|2|3|4",
      correct: "2|4",
      tolerance: "",
      tolerance_type: "",
      unit: "",
      flags: "partial_credit",
    },
    {
      type: "TRUE_FALSE",
      stem: "The heart has four chambers.",
      explanation: "Two atria and two ventricles.",
      difficulty: "1",
      points: "5",
      options: "True|False",
      correct: "true",
      tolerance: "",
      tolerance_type: "",
      unit: "",
      flags: "",
    },
    {
      type: "NUMERIC",
      stem: "Standard gravity in m/s²?",
      explanation: "",
      difficulty: "2",
      points: "10",
      options: "",
      correct: "9.81",
      tolerance: "0.1",
      tolerance_type: "absolute",
      unit: "m/s²",
      flags: "",
    },
    {
      type: "SHORT_TEXT",
      stem: "Chemical formula of water?",
      explanation: "",
      difficulty: "1",
      points: "5",
      options: "",
      correct: "H2O|water",
      tolerance: "",
      tolerance_type: "",
      unit: "",
      flags: "",
    },
  ];
  return Papa.unparse({
    fields: [...CSV_COLUMNS],
    data: rows.map((row) => CSV_COLUMNS.map((c) => row[c as keyof typeof row] ?? "")),
  });
}

export function buildJsonTemplate(): string {
  return JSON.stringify(
    {
      format: "questforge-questions",
      version: 1,
      questions: [
        {
          stem: "Arrange the airway generations from proximal to distal.",
          explanation: "Trachea → bronchi → bronchioles → alveoli.",
          difficulty: 3,
          points: 15,
          tags: ["anatomy"],
          typePayload: {
            kind: "ORDERING",
            items: [
              { text: "Trachea" },
              { text: "Main bronchi" },
              { text: "Bronchioles" },
              { text: "Alveoli" },
            ],
          },
        },
        {
          stem: "Match each country with its capital.",
          explanation: "",
          difficulty: 2,
          points: 15,
          tags: [],
          typePayload: {
            kind: "MATCHING",
            pairs: [
              { left: "France", right: "Paris" },
              { left: "Japan", right: "Tokyo" },
            ],
            partialCredit: true,
          },
        },
      ],
    },
    null,
    2,
  );
}

/** Re-validate stored content and convert for export. Returns null for rows
 * whose content fails to parse (defensive; should not happen). */
export function toExportable(question: {
  stem: string;
  explanation: string | null;
  hint?: string | null;
  difficulty: number;
  points: number;
  tags: string[];
  content: unknown;
}): ExportableQuestion | null {
  const content = questionContentSchema.safeParse(question.content);
  if (!content.success) {
    return null;
  }
  return {
    stem: question.stem,
    explanation: question.explanation,
    hint: question.hint ?? null,
    difficulty: question.difficulty,
    points: question.points,
    tags: question.tags,
    content: content.data,
  };
}

export const IMPORTABLE_TYPES = QUESTION_TYPES;
