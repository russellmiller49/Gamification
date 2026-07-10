import JSZip from "jszip";
import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import { buildExportPackage } from "@/modules/publishing/export/service";
import { publishGame } from "@/modules/publishing/service";
import { createGameWithQuestions, truncateAll } from "./helpers/db";

beforeEach(async () => {
  await truncateAll();
});

describe("buildExportPackage", () => {
  it("zips a self-contained player.html and README for the published version", async () => {
    const { creatorId, gameId } = await createGameWithQuestions();
    const published = await publishGame(creatorId, gameId);
    if (!published.ok) {
      throw new Error("fixture publish failed");
    }

    const pack = await buildExportPackage(creatorId, gameId);
    expect(pack.filename).toMatch(/-v1-offline\.zip$/);

    const zip = await JSZip.loadAsync(pack.zip);
    const playerFile = zip.file("player.html");
    const readmeFile = zip.file("README.txt");
    expect(playerFile).not.toBeNull();
    expect(readmeFile).not.toBeNull();

    const html = await playerFile!.async("string");
    // Game content is embedded…
    expect(html).toContain("Integration Test Game");
    expect(html).toContain("What is 2 + 2?");
    expect(html).toContain("Which planet is closest to the sun?");
    expect(html).toContain("QFGrader");
    // …and nothing points back to the server.
    expect(html).not.toMatch(/src="https?:/i);
    expect(html).not.toMatch(/<link\s/i);

    const readme = await readmeFile!.async("string");
    expect(readme).toContain("Integration Test Game");
    expect(readme).toContain("LIMITATIONS");
  });

  it("refuses to export an unpublished game", async () => {
    const { creatorId, gameId } = await createGameWithQuestions();
    await expect(buildExportPackage(creatorId, gameId)).rejects.toMatchObject({
      code: "UNPROCESSABLE",
    });
  });

  it("refuses non-owners", async () => {
    const { creatorId, gameId } = await createGameWithQuestions();
    const published = await publishGame(creatorId, gameId);
    if (!published.ok) {
      throw new Error("fixture publish failed");
    }
    const stranger = await prisma.creator.create({
      data: {
        email: "stranger@example.com",
        name: "Stranger",
        passwordHash: "irrelevant",
      },
    });
    await expect(buildExportPackage(stranger.id, gameId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("exports the LIVE version, not the newest draft edits", async () => {
    const { creatorId, gameId, questionIds } = await createGameWithQuestions();
    const published = await publishGame(creatorId, gameId);
    if (!published.ok) {
      throw new Error("fixture publish failed");
    }
    // Draft edit after publish must not leak into the export.
    await prisma.question.update({
      where: { id: questionIds[0]! },
      data: { stem: "EDITED DRAFT STEM" },
    });

    const pack = await buildExportPackage(creatorId, gameId);
    const zip = await JSZip.loadAsync(pack.zip);
    const html = await zip.file("player.html")!.async("string");
    expect(html).toContain("What is 2 + 2?");
    expect(html).not.toContain("EDITED DRAFT STEM");
  });
});
