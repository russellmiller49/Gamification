"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  publishGameAction,
  rollbackGameAction,
  unpublishGameAction,
} from "@/modules/publishing/actions";
import type { PublishIssue } from "@/modules/publishing/validation";

interface VersionRow {
  versionNumber: number;
  publishedAt: Date;
  isLive: boolean;
}

interface PublishPanelProps {
  gameId: string;
  gameTitle: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  playUrl: string;
  versions: VersionRow[];
}

function embedSnippet(playUrl: string, title: string): string {
  return [
    `<iframe`,
    `  src="${playUrl}?embed=1"`,
    `  width="100%"`,
    `  height="700"`,
    `  style="border:0;"`,
    `  allow="fullscreen"`,
    `  loading="lazy"`,
    `  title="${title.replace(/"/g, "&quot;")}"`,
    `></iframe>`,
  ].join("\n");
}

async function copyToClipboard(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
  } catch {
    toast.error("Could not copy — select and copy manually.");
  }
}

export function PublishPanel({
  gameId,
  gameTitle,
  status,
  playUrl,
  versions,
}: PublishPanelProps) {
  const router = useRouter();
  const [publishing, setPublishing] = useState(false);
  const [issues, setIssues] = useState<PublishIssue[]>([]);

  const isPublished = status === "PUBLISHED";
  const liveVersion = versions.find((version) => version.isLive);

  async function handlePublish() {
    setPublishing(true);
    setIssues([]);
    try {
      const result = await publishGameAction({ gameId });
      if (!result.ok) {
        if (result.issues && result.issues.length > 0) {
          setIssues(result.issues);
        } else {
          toast.error(result.error);
        }
        return;
      }
      toast.success(`Published version ${result.versionNumber}`);
      router.refresh();
    } finally {
      setPublishing(false);
    }
  }

  async function handleRollback(versionNumber: number) {
    const result = await rollbackGameAction({ gameId, versionNumber });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(`Version ${versionNumber} is now live`);
    router.refresh();
  }

  async function handleUnpublish() {
    const confirmed = window.confirm(
      "Unpublish this game? The share link will stop working until you publish again.",
    );
    if (!confirmed) {
      return;
    }
    const result = await unpublishGameAction({ gameId });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Game unpublished");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>Publishing</CardTitle>
          <Badge variant={isPublished ? "default" : "secondary"}>
            {isPublished && liveVersion
              ? `Live · v${liveVersion.versionNumber}`
              : status.toLowerCase()}
          </Badge>
        </div>
        <CardDescription>
          {isPublished
            ? "Draft edits stay private until you publish a new version."
            : "Publishing compiles a frozen copy of the game and turns on the share link."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2">
          <Button onClick={handlePublish} disabled={publishing}>
            {publishing
              ? "Publishing…"
              : isPublished
                ? "Publish new version"
                : "Publish"}
          </Button>
          {isPublished ? (
            <Button variant="outline" onClick={handleUnpublish}>
              Unpublish
            </Button>
          ) : null}
        </div>

        {issues.length > 0 ? (
          <div
            role="alert"
            className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-3"
          >
            <p className="text-sm font-medium text-destructive">
              Fix these before publishing:
            </p>
            <ul className="list-inside list-disc space-y-1 text-sm text-destructive">
              {issues.map((issue, index) => (
                <li key={`${issue.path}-${index}`}>{issue.message}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {isPublished ? (
          <>
            <div className="space-y-2">
              <Label htmlFor="share-link">Share link</Label>
              <div className="flex gap-2">
                <Input
                  id="share-link"
                  readOnly
                  value={playUrl}
                  onFocus={(event) => event.target.select()}
                />
                <Button
                  variant="outline"
                  onClick={() => copyToClipboard(playUrl, "Link")}
                >
                  Copy
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Who can open this link is controlled in Access &amp;
                embedding below.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="embed-code">Embed on your website</Label>
              <Textarea
                id="embed-code"
                readOnly
                rows={6}
                className="font-mono text-xs"
                value={embedSnippet(playUrl, gameTitle)}
                onFocus={(event) => event.target.select()}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  copyToClipboard(embedSnippet(playUrl, gameTitle), "Embed code")
                }
              >
                Copy embed code
              </Button>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Offline package</p>
              {/* Plain anchor (not next/link): a file download, not a navigation. */}
              <a
                className={buttonVariants({ variant: "outline", size: "sm" })}
                href={`/api/games/${gameId}/export`}
                download
              >
                Download offline package (.zip)
              </a>
              <p className="text-xs text-muted-foreground">
                A single-file player for use without internet. Contains the
                answer key for on-device grading — share as practice
                material, not as an assessment.
              </p>
            </div>
          </>
        ) : null}

        {versions.length > 0 ? (
          <>
            <Separator />
            <div className="space-y-2">
              <p className="text-sm font-medium">Version history</p>
              <ul className="space-y-1">
                {versions.map((version) => (
                  <li
                    key={version.versionNumber}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <span>
                      v{version.versionNumber} ·{" "}
                      {version.publishedAt.toLocaleString()}
                    </span>
                    {version.isLive ? (
                      <Badge>live</Badge>
                    ) : isPublished ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRollback(version.versionNumber)}
                      >
                        Make live
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
