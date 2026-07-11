import { notFound } from "next/navigation";

import { BESTIARY_KEYS, type BestiaryKey } from "@/modules/runtime/bestiary";
import { StageHarness } from "./StageHarness";

// The QF_DEV_STAGE gate must be evaluated per-request, never at build time.
export const dynamic = "force-dynamic";

/**
 * Dev-only art-capture harness (cinematic stills, sprite previews).
 * Hard-gated behind QF_DEV_STAGE=1 — a plain 404 otherwise, so it can
 * never leak into a real deployment.
 */
export default async function DevStagePage({
  searchParams,
}: {
  searchParams: Promise<{ key?: string; rot?: string }>;
}) {
  if (process.env.QF_DEV_STAGE !== "1") {
    notFound();
  }
  const { key, rot } = await searchParams;
  const enemyKey = (BESTIARY_KEYS as readonly string[]).includes(key ?? "")
    ? (key as BestiaryKey)
    : "void-serpent";
  const rotation = rot !== undefined ? Number(rot) : Math.PI;
  return <StageHarness enemyKey={enemyKey} rotation={rotation} />;
}
