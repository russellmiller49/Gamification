import { BESTIARY, type BestiaryKey } from "@/modules/runtime/bestiary";
import { defaultEnemyFor } from "@/modules/runtime/battle";
import type { QuestState } from "@/modules/runtime/plan";
import type { PlayerGameView } from "@/modules/runtime/player-view";

/**
 * Overworld layout + movement math. Pure (no three.js) so every rule the
 * hero obeys — bounds, locked-island collision, guardian trigger radius —
 * is unit-testable. The React layer feeds `stepHero` from its frame loop
 * and renders the result.
 */

export interface OverworldNode {
  questId: string;
  title: string;
  chapterTitle: string;
  /** 1-based position across the whole game. */
  position: number;
  unlocked: boolean;
  satisfied: boolean;
  answered: number;
  bestiaryKey: BestiaryKey;
  enemyName: string;
  x: number;
  z: number;
}

/** Quests unlock sequentially; each island sits on a winding sine path. */
export function buildOverworldNodes(
  view: PlayerGameView,
  questStates: QuestState[],
): OverworldNode[] {
  const stateByQuest = new Map(questStates.map((s) => [s.questId, s]));
  const nodes: OverworldNode[] = [];
  let previousSatisfied = true;
  let index = 0;
  const total = view.chapters.reduce(
    (sum, chapter) => sum + chapter.quests.length,
    0,
  );
  for (const chapter of view.chapters) {
    for (const quest of chapter.quests) {
      const state = stateByQuest.get(quest.id);
      const satisfied = state?.satisfied ?? false;
      const fallback = defaultEnemyFor(quest.id);
      const bestiaryKey =
        (quest.enemy?.bestiaryKey as BestiaryKey | null) ?? fallback.bestiaryKey;
      nodes.push({
        questId: quest.id,
        title: quest.title,
        chapterTitle: chapter.title,
        position: index + 1,
        unlocked: previousSatisfied,
        satisfied,
        answered: state?.answered ?? 0,
        bestiaryKey,
        enemyName:
          quest.enemy?.name ?? BESTIARY[bestiaryKey]?.defaultName ?? fallback.name,
        x: (index - (total - 1) / 2) * 3.0,
        z: Math.sin(index * 1.25) * 1.3,
      });
      previousSatisfied = previousSatisfied && satisfied;
      index += 1;
    }
  }
  return nodes;
}

export const OVERWORLD = {
  /** World units per second. */
  HERO_SPEED: 3.2,
  /** Contact with an unlocked guardian inside this radius starts its battle. */
  TRIGGER_RADIUS: 1.15,
  /** Locked islands are solid out to this radius — the hero slides off. */
  BLOCK_RADIUS: 1.6,
  /** Tap-target reached when this close. */
  ARRIVE_EPSILON: 0.15,
  BOUNDS_PAD_X: 2.5,
  BOUNDS_Z: 3.4,
  /** Freeze-frame before a walk-in encounter fires. */
  ENTER_LOCK_MS: 350,
} as const;

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function overworldBounds(nodes: OverworldNode[]): Bounds {
  const xs = nodes.map((node) => node.x);
  const minX = (xs.length ? Math.min(...xs) : 0) - OVERWORLD.BOUNDS_PAD_X;
  const maxX = (xs.length ? Math.max(...xs) : 0) + OVERWORLD.BOUNDS_PAD_X;
  return { minX, maxX, minZ: -OVERWORLD.BOUNDS_Z, maxZ: OVERWORLD.BOUNDS_Z };
}

export interface HeroPose {
  x: number;
  z: number;
  /** Radians around Y; the render layer eases toward this. */
  facing: number;
}

/** The hero wakes up next to the frontier island (first open quest). */
export function heroSpawn(nodes: OverworldNode[]): { x: number; z: number } {
  const frontier =
    nodes.find((node) => node.unlocked && !node.satisfied) ??
    nodes[nodes.length - 1];
  if (!frontier) {
    return { x: 0, z: 1.1 };
  }
  return { x: frontier.x - 1.5, z: frontier.z + 1.1 };
}

export interface KeysState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

export interface MoveIntent {
  /** Normalized direction; both zero when idle. */
  dirX: number;
  dirZ: number;
}

/**
 * Merge keyboard (wins) with a tap-to-walk target into a single intent.
 * Screen-up (arrow up) walks away from the camera, i.e. −z.
 */
export function resolveIntent(
  keys: KeysState,
  target: { x: number; z: number } | null,
  pose: HeroPose,
): MoveIntent {
  let dirX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  let dirZ = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
  if (dirX === 0 && dirZ === 0 && target) {
    dirX = target.x - pose.x;
    dirZ = target.z - pose.z;
    if (Math.hypot(dirX, dirZ) <= OVERWORLD.ARRIVE_EPSILON) {
      return { dirX: 0, dirZ: 0 };
    }
  }
  const length = Math.hypot(dirX, dirZ);
  if (length === 0) {
    return { dirX: 0, dirZ: 0 };
  }
  return { dirX: dirX / length, dirZ: dirZ / length };
}

export interface StepOutcome {
  pose: HeroPose;
  moving: boolean;
  /** Quest whose guardian the hero just reached (unlocked + unsatisfied). */
  encounter: string | null;
  /** Locked island the hero bumped into this step (for status text). */
  blockedBy: string | null;
}

/**
 * Advance the hero one frame. Locked islands are solid (slide along their
 * edge); cleared islands are walkable; contact with an open guardian
 * reports an encounter. dt is clamped so background-tab jank can't
 * teleport the hero.
 */
export function stepHero(
  pose: HeroPose,
  intent: MoveIntent,
  dtSeconds: number,
  nodes: OverworldNode[],
  bounds: Bounds,
): StepOutcome {
  const dt = Math.min(Math.max(dtSeconds, 0), 0.1);
  const moving = intent.dirX !== 0 || intent.dirZ !== 0;
  let x = pose.x + intent.dirX * OVERWORLD.HERO_SPEED * dt;
  let z = pose.z + intent.dirZ * OVERWORLD.HERO_SPEED * dt;

  x = Math.min(bounds.maxX, Math.max(bounds.minX, x));
  z = Math.min(bounds.maxZ, Math.max(bounds.minZ, z));

  let blockedBy: string | null = null;
  for (const node of nodes) {
    if (node.unlocked) {
      continue; // open or cleared islands are never solid
    }
    const dx = x - node.x;
    const dz = z - node.z;
    const distance = Math.hypot(dx, dz);
    if (distance < OVERWORLD.BLOCK_RADIUS) {
      // Project out to the block circle — slide, don't stick.
      if (distance === 0) {
        x = node.x + OVERWORLD.BLOCK_RADIUS;
      } else {
        x = node.x + (dx / distance) * OVERWORLD.BLOCK_RADIUS;
        z = node.z + (dz / distance) * OVERWORLD.BLOCK_RADIUS;
      }
      blockedBy = node.questId;
    }
  }

  let encounter: string | null = null;
  for (const node of nodes) {
    if (!node.unlocked || node.satisfied) {
      continue;
    }
    if (Math.hypot(x - node.x, z - node.z) <= OVERWORLD.TRIGGER_RADIUS) {
      encounter = node.questId;
      break;
    }
  }

  const facing = moving ? Math.atan2(intent.dirX, intent.dirZ) : pose.facing;
  return { pose: { x, z, facing }, moving, encounter, blockedBy };
}
