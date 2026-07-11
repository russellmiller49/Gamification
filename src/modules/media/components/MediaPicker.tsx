"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { listMediaAction } from "@/modules/media/actions";
import type { MediaAssetView } from "@/modules/media/service";

type PickerKind = "VIDEO" | "AUDIO" | "CAPTIONS";

const KIND_META: Record<
  PickerKind,
  { label: string; accept: string; help: string }
> = {
  VIDEO: {
    label: "Video",
    accept: "video/mp4,video/webm",
    help: "MP4 or WebM, up to 100 MB",
  },
  AUDIO: {
    label: "Audio",
    accept: "audio/mpeg,audio/mp4,audio/ogg,audio/wav",
    help: "MP3, M4A, OGG, or WAV, up to 30 MB",
  },
  CAPTIONS: {
    label: "Captions",
    accept: "text/vtt,.vtt",
    help: "WebVTT (.vtt), up to 1 MB",
  },
};

export interface MediaSelection {
  assetId: string;
  fileName: string;
}

interface MediaPickerProps {
  kind: PickerKind;
  value: MediaSelection | null;
  onChange: (value: MediaSelection | null) => void;
  /** Reports the signed preview URL of the selection (or null). */
  onPreviewUrl?: (url: string | null) => void;
  /** Field label override (defaults to the kind). */
  label?: string;
  required?: boolean;
}

/**
 * Attach a video/audio/captions asset: upload or reuse from the library.
 * The generalization of ImagePicker for non-image kinds (no alt text here —
 * transcripts/captions carry accessibility at the usage site).
 */
export function MediaPicker({
  kind,
  value,
  onChange,
  onPreviewUrl,
  label,
  required = false,
}: MediaPickerProps) {
  const meta = KIND_META[kind];
  const [dialogOpen, setDialogOpen] = useState(false);
  const [assets, setAssets] = useState<MediaAssetView[] | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if ((dialogOpen || value) && assets === null) {
      void listMediaAction({ kind }).then((result) => {
        if (result.ok) {
          setAssets(result.data.assets);
        }
      });
    }
  }, [dialogOpen, value, assets, kind]);

  const selectedAsset = value
    ? (assets?.find((asset) => asset.id === value.assetId) ?? null)
    : null;
  const selectedUrl = selectedAsset?.url ?? null;
  // Stored selections (loaded from a saved config) carry only the assetId, so
  // prefer the library's file name once it resolves.
  const displayName = value ? selectedAsset?.fileName || value.fileName : "";

  useEffect(() => {
    onPreviewUrl?.(selectedUrl);
  }, [selectedUrl, onPreviewUrl]);

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/media/upload", {
        method: "POST",
        body: formData,
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(body?.error?.message ?? "Upload failed");
        return;
      }
      setAssets((previous) =>
        previous
          ? [
              {
                id: body.assetId,
                fileName: body.fileName,
                altText: "",
                sizeBytes: file.size,
                createdAt: new Date(),
                url: body.url,
              },
              ...previous,
            ]
          : previous,
      );
      onChange({ assetId: body.assetId, fileName: body.fileName });
      setDialogOpen(false);
      toast.success(`${meta.label} uploaded`);
    } catch {
      toast.error("Upload failed — check your connection.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-2">
      <Label>
        {label ?? meta.label}{" "}
        {!required ? (
          <span className="font-normal text-muted-foreground">(optional)</span>
        ) : null}
      </Label>

      {value ? (
        <div className="space-y-2 rounded-lg border p-3">
          {kind === "VIDEO" && selectedUrl ? (
            <video
              src={selectedUrl}
              controls
              preload="metadata"
              className="max-h-48 w-full rounded-md border bg-black"
            />
          ) : kind === "AUDIO" && selectedUrl ? (
            <audio src={selectedUrl} controls preload="metadata" className="w-full" />
          ) : (
            <p className="truncate text-sm">📄 {displayName}</p>
          )}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDialogOpen(true)}
            >
              Change
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange(null)}
            >
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setDialogOpen(true)}
          >
            Add {meta.label.toLowerCase()}
          </Button>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Choose {meta.label.toLowerCase()}</DialogTitle>
            <DialogDescription>
              Upload a new file ({meta.help}) or reuse one from your library.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <input
                type="file"
                accept={meta.accept}
                aria-label={`Upload ${meta.label.toLowerCase()}`}
                disabled={uploading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void handleUpload(file);
                  }
                  event.target.value = "";
                }}
                className="text-sm"
              />
              {uploading ? (
                <span className="text-sm text-muted-foreground">Uploading…</span>
              ) : null}
            </div>

            {assets === null ? (
              <p className="text-sm text-muted-foreground">Loading library…</p>
            ) : assets.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing here yet — upload your first file above.
              </p>
            ) : (
              <ul className="space-y-2">
                {assets.map((asset) => (
                  <li key={asset.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange({ assetId: asset.id, fileName: asset.fileName });
                        setDialogOpen(false);
                      }}
                      className="flex w-full items-center gap-3 rounded-lg border p-2 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span aria-hidden>
                        {kind === "VIDEO" ? "🎬" : kind === "AUDIO" ? "🎵" : "📄"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">
                          {asset.fileName}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {(asset.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
