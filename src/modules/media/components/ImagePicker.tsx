"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listImagesAction } from "@/modules/media/actions";
import type { MediaAssetView } from "@/modules/media/service";
import type { QuestionImage } from "@/modules/questions/content-schemas";

interface ImagePickerProps {
  value: QuestionImage | null;
  onChange: (value: QuestionImage | null) => void;
  /** Reports the signed preview URL of the current selection (or null). */
  onPreviewUrl?: (url: string | null) => void;
}

/**
 * Attach an image to a question: upload a new file or reuse any image from
 * the media library. Alt text is required before publishing.
 */
export function ImagePicker({ value, onChange, onPreviewUrl }: ImagePickerProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [assets, setAssets] = useState<MediaAssetView[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Load the library when the picker opens, or on mount when editing a
  // question that already has an image (to show its preview).
  useEffect(() => {
    if ((dialogOpen || value) && assets === null) {
      void listImagesAction().then((result) => {
        if (result.ok) {
          setAssets(result.data.assets);
        }
      });
    }
  }, [dialogOpen, value, assets]);

  const selectedUrl = value
    ? (assets?.find((asset) => asset.id === value.assetId)?.url ?? null)
    : null;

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
                altText: body.altText,
                sizeBytes: file.size,
                createdAt: new Date(),
                url: body.url,
              },
              ...previous,
            ]
          : previous,
      );
      onChange({ assetId: body.assetId, altText: body.altText || "" });
      setDialogOpen(false);
      toast.success("Image uploaded");
    } catch {
      toast.error("Upload failed — check your connection.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-2">
      <Label>
        Image{" "}
        <span className="font-normal text-muted-foreground">(optional)</span>
      </Label>

      {value ? (
        <div className="space-y-2 rounded-lg border p-3">
          {selectedUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed storage URL
            <img
              src={selectedUrl}
              alt={value.altText || "Attached image"}
              className="max-h-40 rounded-md border object-contain"
            />
          ) : (
            <p className="text-sm text-muted-foreground">Image attached</p>
          )}
          <div className="space-y-1">
            <Label htmlFor="image-alt">Alternative text (required)</Label>
            <Input
              id="image-alt"
              value={value.altText}
              placeholder="Describe the image for screen readers"
              onChange={(event) =>
                onChange({ ...value, altText: event.target.value })
              }
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDialogOpen(true)}
            >
              Change image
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
            Add image
          </Button>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Choose an image</DialogTitle>
            <DialogDescription>
              Upload a new image (PNG, JPEG, WebP, GIF, or SVG — up to 10 MB)
              or reuse one from your library.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                aria-label="Upload an image"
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
                No images yet — upload your first one above.
              </p>
            ) : (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {assets.map((asset) => (
                  <li key={asset.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange({
                          assetId: asset.id,
                          altText: value?.altText || asset.altText || "",
                        });
                        setDialogOpen(false);
                      }}
                      className="w-full space-y-1 rounded-lg border p-2 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URL */}
                      <img
                        src={asset.url}
                        alt={asset.altText || asset.fileName}
                        className="h-24 w-full rounded object-cover"
                      />
                      <span className="block truncate text-xs text-muted-foreground">
                        {asset.fileName}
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
