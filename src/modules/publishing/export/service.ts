import JSZip from "jszip";

import { unprocessable } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getTheme, readableTextColor } from "@/modules/games/themes";
import { getOwnedGame } from "@/modules/games/service";
import { getObjectBytes } from "@/modules/media/storage";
import { iterateActivities, loadDefinition } from "@/modules/publishing/definition";
import {
  buildPlayerHtml,
  type ExportChapter,
} from "@/modules/publishing/export/player-template";

/**
 * Static export: the published snapshot compiled into a single offline
 * player.html (images inlined as data URIs) plus a README, zipped.
 * Creator-only — the file necessarily contains the answer key.
 */

// Concrete hex approximations of the preset accent classes (the offline
// player can't use Tailwind). Custom themeConfig colors override these.
const PRESET_ACCENT_HEX: Record<string, string> = {
  classic: "#0f172a",
  "emerald-quest": "#059669",
  "deep-space": "#6366f1",
  clinical: "#0369a1",
};

function buildReadme(input: {
  title: string;
  versionNumber: number;
  exportedAt: Date;
}): string {
  return `${input.title} — offline package
Exported from QuestForge (version ${input.versionNumber}, ${input.exportedAt.toISOString()})

HOW TO USE
  Open player.html in any modern browser. No internet connection, server,
  or installation is needed. Progress (answers, score) is saved in that
  browser's local storage; use "Start over" to clear it.

WHAT'S INCLUDED
  - Every chapter, quest, and question from the published version, in order.
  - Immediate feedback with explanations and hints, graded on the device
    with the same rules as the online game (including partial credit).
  - Question images, embedded in the file.

LIMITATIONS (compared to the hosted game)
  - The answer key is embedded in player.html (offline grading requires
    it). A curious learner can find it via "view source" — treat exports
    as practice material, not assessments.
  - No results reach the creator: sessions, analytics, and progress
    tracking only work on the hosted game.
  - Encounters are simplified: every question is shown in authored order
    (no random subsets), with unlimited retries and a "Show answer" option.
  - Rich text is shown as plain text; math formulas are not rendered.
  - Hotspot and labeling questions (which need interactive images) and
    attached audio/video play only in the hosted game.
  - XP levels, quest maps, and access protection do not apply offline.
  - Battle mode (enemies, HP, powers) is a hosted-game experience — the
    offline copy plays as a plain practice sheet.
`;
}

export interface ExportPackage {
  filename: string;
  zip: Buffer;
}

export async function buildExportPackage(
  creatorId: string,
  gameId: string,
  now = new Date(),
): Promise<ExportPackage> {
  const game = await getOwnedGame(creatorId, gameId);
  if (game.status !== "PUBLISHED" || !game.currentVersionId) {
    throw unprocessable("Publish the game before exporting an offline copy");
  }
  const version = await prisma.gameVersion.findUniqueOrThrow({
    where: { id: game.currentVersionId },
  });
  const definition = loadDefinition(version.definition);

  // Inline every referenced question image as a data URI.
  const assetIds = new Set<string>();
  for (const { activity } of iterateActivities(definition)) {
    if (activity.question.image) {
      assetIds.add(activity.question.image.assetId);
    }
  }
  const assets = await prisma.mediaAsset.findMany({
    where: { id: { in: [...assetIds] }, creatorId, deletedAt: null },
  });
  const dataUris = new Map<string, string>();
  for (const asset of assets) {
    const bytes = await getObjectBytes(asset.storageKey);
    dataUris.set(
      asset.id,
      `data:${asset.mimeType};base64,${bytes.toString("base64")}`,
    );
  }

  const chapters: ExportChapter[] = definition.chapters.map((chapter) => ({
    title: chapter.title,
    quests: chapter.quests.map((quest) => ({
      title: quest.title,
      description: quest.description,
      questions: quest.activities.map((activity) => ({
        nodeId: activity.id,
        type: activity.question.type,
        stem: activity.question.stem,
        explanation: activity.question.explanation ?? "",
        hint: activity.question.hint ?? "",
        points: activity.question.points,
        imageDataUri: activity.question.image
          ? (dataUris.get(activity.question.image.assetId) ?? null)
          : null,
        imageAlt: activity.question.image?.altText ?? "",
        content: activity.question.content,
      })),
    })),
  }));

  const themeConfig = definition.game.themeConfig;
  const accentColor =
    themeConfig.accentColor ??
    PRESET_ACCENT_HEX[definition.game.themeKey] ??
    "#0f172a";

  const html = buildPlayerHtml({
    slug: definition.game.slug,
    versionNumber: version.versionNumber,
    title: definition.game.title,
    description: definition.game.description,
    subject: definition.game.subject,
    audience: definition.game.audience,
    xpLabel: themeConfig.xpLabel ?? getTheme(definition.game.themeKey).xpLabel,
    completionMessage: themeConfig.completionMessage ?? "Quest complete",
    accentColor,
    accentText: readableTextColor(accentColor),
    showPoints: definition.game.mechanics.showXp,
    chapters,
  });

  const zip = new JSZip();
  zip.file("player.html", html);
  zip.file(
    "README.txt",
    buildReadme({
      title: definition.game.title,
      versionNumber: version.versionNumber,
      exportedAt: now,
    }),
  );
  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  });

  return {
    filename: `${definition.game.slug}-v${version.versionNumber}-offline.zip`,
    zip: buffer,
  };
}
