"use client";

import { useState } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  regenerateAccessCodeAction,
  updateAccessAction,
} from "@/modules/games/access-actions";

type AccessMode = "PUBLIC" | "PASSWORD" | "ACCESS_CODE";

interface AccessPanelProps {
  gameId: string;
  accessMode: AccessMode;
  hasPassword: boolean;
  accessCode: string | null;
  availableFrom: string | null; // ISO
  availableUntil: string | null; // ISO
  embedAllowedOrigins: string[];
}

const MODE_HELP: Record<AccessMode, string> = {
  PUBLIC: "Anyone with the link can play.",
  PASSWORD: "Learners must enter a password before playing.",
  ACCESS_CODE: "Learners must enter a short join code before playing.",
};

/** ISO string → datetime-local input value (local time, minute precision). */
function toLocalInputValue(iso: string | null): string {
  if (!iso) {
    return "";
  }
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function AccessPanel({
  gameId,
  accessMode,
  hasPassword,
  accessCode,
  availableFrom,
  availableUntil,
  embedAllowedOrigins,
}: AccessPanelProps) {
  const router = useRouter();
  const [mode, setMode] = useState<AccessMode>(accessMode);
  const [newPassword, setNewPassword] = useState("");
  const [code, setCode] = useState(accessCode);
  const [from, setFrom] = useState(toLocalInputValue(availableFrom));
  const [until, setUntil] = useState(toLocalInputValue(availableUntil));
  const [originsText, setOriginsText] = useState(
    embedAllowedOrigins.join("\n"),
  );
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      const result = await updateAccessAction({
        gameId,
        accessMode: mode,
        newPassword,
        availableFrom: from ? new Date(from).toISOString() : null,
        availableUntil: until ? new Date(until).toISOString() : null,
        embedOriginsText: originsText,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setCode(result.data.accessCode);
      setNewPassword("");
      toast.success("Access settings saved — they take effect immediately");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleRegenerate() {
    setRegenerating(true);
    try {
      const result = await regenerateAccessCodeAction({ gameId });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setCode(result.data.accessCode);
      toast.success("New access code generated — the old one no longer works");
      router.refresh();
    } finally {
      setRegenerating(false);
    }
  }

  async function handleCopyCode() {
    if (!code) {
      return;
    }
    await navigator.clipboard.writeText(code);
    toast.success("Access code copied");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Access &amp; embedding</CardTitle>
        <CardDescription>
          Who can play, when, and which sites may embed this game. Changes
          apply to the live game immediately.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="access-mode">Who can play</Label>
          <select
            id="access-mode"
            value={mode}
            onChange={(event) => setMode(event.target.value as AccessMode)}
            className="h-9 w-full rounded-md border bg-background px-2 text-sm"
          >
            <option value="PUBLIC">Public — anyone with the link</option>
            <option value="PASSWORD">Password protected</option>
            <option value="ACCESS_CODE">Access code</option>
          </select>
          <p className="text-xs text-muted-foreground">{MODE_HELP[mode]}</p>
        </div>

        {mode === "PASSWORD" ? (
          <div className="space-y-1.5">
            <Label htmlFor="access-password">
              {hasPassword ? "Replace password" : "Set password"}
            </Label>
            <Input
              id="access-password"
              type="password"
              value={newPassword}
              autoComplete="new-password"
              placeholder={
                hasPassword ? "Leave blank to keep current password" : ""
              }
              onChange={(event) => setNewPassword(event.target.value)}
            />
            {hasPassword ? (
              <p className="text-xs text-muted-foreground">
                A password is set. It is stored hashed and can be replaced but
                not viewed.
              </p>
            ) : null}
          </div>
        ) : null}

        {mode === "ACCESS_CODE" ? (
          <div className="space-y-1.5">
            <Label>Access code</Label>
            {code ? (
              <div className="flex items-center gap-2">
                <span className="rounded-md border bg-muted px-3 py-1.5 font-mono text-base tracking-widest">
                  {code}
                </span>
                <Button variant="outline" size="sm" onClick={handleCopyCode}>
                  Copy
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRegenerate}
                  disabled={regenerating}
                >
                  {regenerating ? "Generating…" : "Regenerate"}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                A code will be generated when you save.
              </p>
            )}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label>Availability window</Label>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label
                htmlFor="available-from"
                className="text-xs font-normal text-muted-foreground"
              >
                Opens
              </Label>
              <Input
                id="available-from"
                type="datetime-local"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label
                htmlFor="available-until"
                className="text-xs font-normal text-muted-foreground"
              >
                Closes
              </Label>
              <Input
                id="available-until"
                type="datetime-local"
                value={until}
                onChange={(event) => setUntil(event.target.value)}
              />
            </div>
          </div>
          <div className="flex gap-2">
            {from || until ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFrom("");
                  setUntil("");
                }}
              >
                Clear window
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">
                Leave empty to keep the game always available.
              </p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="embed-origins">Embedding allow-list</Label>
          <Textarea
            id="embed-origins"
            value={originsText}
            rows={3}
            placeholder={"https://school.example.com\nhttps://lms.example.org"}
            onChange={(event) => setOriginsText(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            One origin per line. Leave empty to allow embedding on any site.
          </p>
        </div>

        <Button onClick={handleSave} disabled={saving} size="sm">
          {saving ? "Saving…" : "Save access settings"}
        </Button>
      </CardContent>
    </Card>
  );
}
