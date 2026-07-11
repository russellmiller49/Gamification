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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  MapConfig,
  Mechanics,
  ThemeConfig,
} from "@/modules/games/customization";
import {
  updateAppearanceAction,
  updateMapAction,
  updateMechanicsAction,
} from "@/modules/games/customization-actions";
import { ImagePicker } from "@/modules/media/components/ImagePicker";
import type { QuestionImage } from "@/modules/questions/content-schemas";

interface CustomizePanelProps {
  gameId: string;
  themeKey: string;
  themeConfig: ThemeConfig;
  mechanics: Mechanics;
  mapConfig: MapConfig | null;
  quests: { id: string; title: string }[];
}

export function CustomizePanel({
  gameId,
  themeKey,
  themeConfig,
  mechanics,
  mapConfig,
  quests,
}: CustomizePanelProps) {
  return (
    <div className="space-y-6">
      <AppearanceCard
        gameId={gameId}
        themeKey={themeKey}
        themeConfig={themeConfig}
        mapConfig={mapConfig}
        quests={quests}
      />
      <MechanicsCard gameId={gameId} mechanics={mechanics} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Appearance (theme overrides + map entry point)
// ---------------------------------------------------------------------------

function ColorField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="color"
          value={value ?? "#888888"}
          onChange={(event) => onChange(event.target.value)}
          className="h-8 w-12 cursor-pointer rounded border bg-background"
          aria-label={`${label} color picker`}
        />
        <span className="text-xs text-muted-foreground">
          {value ?? "Using theme preset"}
        </span>
        {value ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onChange(null)}
          >
            Reset
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function AppearanceCard({
  gameId,
  themeKey,
  themeConfig,
  mapConfig,
  quests,
}: {
  gameId: string;
  themeKey: string;
  themeConfig: ThemeConfig;
  mapConfig: MapConfig | null;
  quests: { id: string; title: string }[];
}) {
  const router = useRouter();
  const [accentColor, setAccentColor] = useState(themeConfig.accentColor);
  const [backgroundColor, setBackgroundColor] = useState(
    themeConfig.backgroundColor,
  );
  const [xpLabel, setXpLabel] = useState(themeConfig.xpLabel ?? "");
  const [completionMessage, setCompletionMessage] = useState(
    themeConfig.completionMessage ?? "",
  );
  const [saving, setSaving] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      const result = await updateAppearanceAction({
        gameId,
        themeKey,
        themeConfig: {
          accentColor,
          backgroundColor,
          xpLabel: xpLabel.trim().length > 0 ? xpLabel.trim() : null,
          completionMessage:
            completionMessage.trim().length > 0
              ? completionMessage.trim()
              : null,
        },
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Appearance saved — republish to update the live game");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Appearance</CardTitle>
        <CardDescription>
          Colors and wording on top of the &quot;{themeKey}&quot; theme, plus
          the visual quest map.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ColorField
          id="appearance-accent"
          label="Accent color"
          value={accentColor}
          onChange={setAccentColor}
        />
        <ColorField
          id="appearance-background"
          label="Background color"
          value={backgroundColor}
          onChange={setBackgroundColor}
        />
        <div className="space-y-1">
          <Label htmlFor="appearance-xp-label">Points are called…</Label>
          <Input
            id="appearance-xp-label"
            value={xpLabel}
            placeholder="Theme default (e.g. XP, Gems, Fuel)"
            maxLength={30}
            onChange={(event) => setXpLabel(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="appearance-completion">Completion headline</Label>
          <Input
            id="appearance-completion"
            value={completionMessage}
            placeholder="Quest complete"
            maxLength={120}
            onChange={(event) => setCompletionMessage(event.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={handleSave} disabled={saving} size="sm">
            {saving ? "Saving…" : "Save appearance"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setMapOpen(true)}>
            {mapConfig
              ? `Edit quest map (${mapConfig.nodes.length} pins)`
              : "Add a quest map"}
          </Button>
        </div>
      </CardContent>

      {mapOpen ? (
        <MapEditorDialog
          gameId={gameId}
          quests={quests}
          mapConfig={mapConfig}
          open={mapOpen}
          onOpenChange={setMapOpen}
        />
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Mechanics
// ---------------------------------------------------------------------------

function MechanicsCard({
  gameId,
  mechanics,
}: {
  gameId: string;
  mechanics: Mechanics;
}) {
  const router = useRouter();
  const [showXp, setShowXp] = useState(mechanics.showXp);
  const [focusModeEnabled, setFocusModeEnabled] = useState(
    mechanics.focusModeEnabled,
  );
  const [levelsEnabled, setLevelsEnabled] = useState(mechanics.levels.enabled);
  const [battleEnabled, setBattleEnabled] = useState(mechanics.battle.enabled);
  const [thresholds, setThresholds] = useState(
    mechanics.levels.thresholds.map((level) => ({
      name: level.name,
      xp: String(level.xp),
    })),
  );
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      const result = await updateMechanicsAction({
        gameId,
        mechanics: {
          showXp,
          focusModeEnabled,
          battle: { enabled: battleEnabled },
          levels: {
            enabled: levelsEnabled,
            thresholds: thresholds
              .filter((level) => level.name.trim().length > 0)
              .map((level) => ({
                name: level.name.trim(),
                xp: Number(level.xp) || 0,
              })),
          },
        },
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Mechanics saved — republish to update the live game");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Game mechanics</CardTitle>
        <CardDescription>
          Turn systems on or off; rewards reinforce learning, never speed.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={showXp}
            onChange={(event) => setShowXp(event.target.checked)}
            className="size-4 accent-primary"
          />
          Show experience points to learners
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={focusModeEnabled}
            onChange={(event) => setFocusModeEnabled(event.target.checked)}
            className="size-4 accent-primary"
          />
          Offer focus mode (plain study interface)
        </label>
        <div className="space-y-1">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={battleEnabled}
              onChange={(event) => setBattleEnabled(event.target.checked)}
              className="size-4 accent-primary"
            />
            Battle mode (quests play as monster battles)
          </label>
          <p className="pl-6 text-xs text-muted-foreground">
            Correct answers strike the enemy; wrong answers never cost the
            learner progress. Pick each quest&apos;s enemy in Quest settings.
          </p>
        </div>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={levelsEnabled}
              onChange={(event) => setLevelsEnabled(event.target.checked)}
              className="size-4 accent-primary"
            />
            Levels (titles earned as XP grows)
          </label>
          {levelsEnabled ? (
            <div className="space-y-2 rounded-lg border p-3">
              {thresholds.map((level, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    value={level.name}
                    aria-label={`Level ${index + 1} name`}
                    placeholder="Level name"
                    onChange={(event) => {
                      const next = [...thresholds];
                      next[index] = { ...level, name: event.target.value };
                      setThresholds(next);
                    }}
                  />
                  <Input
                    value={level.xp}
                    inputMode="numeric"
                    aria-label={`Level ${index + 1} XP threshold`}
                    className="w-24"
                    onChange={(event) => {
                      const next = [...thresholds];
                      next[index] = { ...level, xp: event.target.value };
                      setThresholds(next);
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={thresholds.length <= 1}
                    onClick={() =>
                      setThresholds(thresholds.filter((_, i) => i !== index))
                    }
                  >
                    Remove
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={thresholds.length >= 20}
                onClick={() =>
                  setThresholds([...thresholds, { name: "", xp: "0" }])
                }
              >
                Add level
              </Button>
            </div>
          ) : null}
        </div>
        <Button onClick={handleSave} disabled={saving} size="sm">
          {saving ? "Saving…" : "Save mechanics"}
        </Button>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Map editor
// ---------------------------------------------------------------------------

function MapEditorDialog({
  gameId,
  quests,
  mapConfig,
  open,
  onOpenChange,
}: {
  gameId: string;
  quests: { id: string; title: string }[];
  mapConfig: MapConfig | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [image, setImage] = useState<QuestionImage | null>(
    mapConfig ? { assetId: mapConfig.assetId, altText: mapConfig.altText } : null,
  );
  const [nodes, setNodes] = useState<Record<string, { x: number; y: number }>>(
    Object.fromEntries(
      (mapConfig?.nodes ?? []).map((node) => [
        node.questId,
        { x: node.x, y: node.y },
      ]),
    ),
  );
  const [selectedQuestId, setSelectedQuestId] = useState<string | null>(
    quests[0]?.id ?? null,
  );
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function handleMapClick(event: React.MouseEvent<HTMLImageElement>) {
    if (!selectedQuestId || !imageRef.current) {
      return;
    }
    const rect = imageRef.current.getBoundingClientRect();
    const x = Math.min(
      100,
      Math.max(0, ((event.clientX - rect.left) / rect.width) * 100),
    );
    const y = Math.min(
      100,
      Math.max(0, ((event.clientY - rect.top) / rect.height) * 100),
    );
    setNodes((previous) => ({
      ...previous,
      [selectedQuestId]: {
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
      },
    }));
  }

  async function handleSave(remove: boolean) {
    setSaving(true);
    try {
      const payload =
        remove || !image
          ? null
          : {
              assetId: image.assetId,
              altText: image.altText || "Quest map",
              nodes: Object.entries(nodes)
                .filter(([questId]) => quests.some((q) => q.id === questId))
                .map(([questId, node]) => ({ questId, x: node.x, y: node.y })),
            };
      const result = await updateMapAction({ gameId, mapConfig: payload });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        remove || !image
          ? "Quest map removed"
          : "Quest map saved — republish to update the live game",
      );
      onOpenChange(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const questIndexById = new Map(quests.map((quest, index) => [quest.id, index]));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Quest map</DialogTitle>
          <DialogDescription>
            Choose a map image, select a quest, then click the map to place its
            pin. Learners will tap pins to enter quests.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <ImagePicker
            value={image}
            onChange={(next) => setImage(next)}
            onPreviewUrl={setImageUrl}
          />

          {image && imageUrl ? (
            <>
              <div className="flex flex-wrap gap-2">
                {quests.map((quest, index) => (
                  <button
                    key={quest.id}
                    type="button"
                    onClick={() => setSelectedQuestId(quest.id)}
                    className={`rounded-full border px-3 py-1 text-sm ${
                      selectedQuestId === quest.id
                        ? "bg-primary text-primary-foreground"
                        : "hover:bg-muted"
                    }`}
                  >
                    {index + 1}. {quest.title}
                    {nodes[quest.id] ? " 📍" : ""}
                  </button>
                ))}
              </div>
              <div className="relative overflow-hidden rounded-lg border">
                {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URL */}
                <img
                  ref={imageRef}
                  src={imageUrl}
                  alt={image.altText || "Quest map"}
                  onClick={handleMapClick}
                  className="block w-full cursor-crosshair"
                />
                {Object.entries(nodes).map(([questId, node]) => {
                  const index = questIndexById.get(questId);
                  if (index === undefined) {
                    return null;
                  }
                  return (
                    <span
                      key={questId}
                      aria-hidden
                      style={{ left: `${node.x}%`, top: `${node.y}%` }}
                      className="pointer-events-none absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-primary text-sm font-bold text-primary-foreground shadow"
                    >
                      {index + 1}
                    </span>
                  );
                })}
              </div>
              {selectedQuestId && nodes[selectedQuestId] ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setNodes((previous) => {
                      const next = { ...previous };
                      delete next[selectedQuestId];
                      return next;
                    })
                  }
                >
                  Remove pin for the selected quest
                </Button>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Pick or upload a map image to start placing quests.
            </p>
          )}

          <div className="flex justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving || !mapConfig}
              onClick={() => handleSave(true)}
            >
              Remove map
            </Button>
            <Button
              type="button"
              disabled={saving || !image}
              onClick={() => handleSave(false)}
            >
              {saving ? "Saving…" : "Save map"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
