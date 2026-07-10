"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  importQuestionsAction,
  type ImportResult,
} from "@/modules/questions/porting-actions";

export function ImportExportPanel({
  bankId,
  bankName,
}: {
  bankId: string;
  bankName: string;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [rowErrors, setRowErrors] = useState<
    { row: number; message: string }[] | null
  >(null);

  async function handleImport(file: File) {
    setImporting(true);
    setRowErrors(null);
    try {
      const formData = new FormData();
      formData.append("bankId", bankId);
      formData.append("file", file);
      const result: ImportResult = await importQuestionsAction(formData);
      if (!result.ok) {
        if (result.rowErrors && result.rowErrors.length > 0) {
          setRowErrors(result.rowErrors);
        }
        toast.error(result.error);
        return;
      }
      toast.success(
        `Imported ${result.imported} ${result.imported === 1 ? "question" : "questions"} into ${bankName}`,
      );
      router.refresh();
    } finally {
      setImporting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Import & export</CardTitle>
        <CardDescription>
          JSON carries every question type; CSV covers choice, true/false,
          numeric, and short-text questions. Imports are all-or-nothing.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<a href={`/api/banks/${bankId}/export?format=json`} />}
          >
            Export JSON
          </Button>
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<a href={`/api/banks/${bankId}/export?format=csv`} />}
          >
            Export CSV
          </Button>
          <span className="text-muted-foreground">·</span>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            aria-label="Import questions file"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                void handleImport(file);
              }
              event.target.value = "";
            }}
          />
          <Button
            size="sm"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
          >
            {importing ? "Importing…" : "Import file"}
          </Button>
          <span className="text-sm text-muted-foreground">
            Templates:{" "}
            <a
              className="underline underline-offset-2"
              href="/api/banks/import-template?format=csv"
            >
              CSV
            </a>{" "}
            ·{" "}
            <a
              className="underline underline-offset-2"
              href="/api/banks/import-template?format=json"
            >
              JSON
            </a>
          </span>
        </div>

        {rowErrors ? (
          <div
            role="alert"
            className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-3"
          >
            <p className="text-sm font-medium text-destructive">
              Fix these rows and re-import (nothing was imported):
            </p>
            <ul className="list-inside list-disc space-y-0.5 text-sm text-destructive">
              {rowErrors.map((error, index) => (
                <li key={index}>
                  Row {error.row}: {error.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
