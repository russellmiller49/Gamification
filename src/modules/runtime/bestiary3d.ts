import type { BestiaryKey } from "@/modules/runtime/bestiary";

/**
 * 3D model registry for battle mode. Maps each bestiary creature (and the
 * learner's hero avatar) to its GLB in /public/models plus the animation
 * clip names inside that file, normalized to logical actions. Two clip
 * vocabularies exist in the source pack (ground vs flying creatures); this
 * registry hides the difference from the battle stage.
 *
 * Models: Quaternius, CC0 — see public/models/CREDITS.md.
 */

export interface Model3d {
  /** Path under /models (served statically). */
  file: string;
  clips: {
    idle: string;
    attack: string;
    hit: string;
    death: string;
    /** Victory/emote clip (falls back to idle when absent). */
    celebrate: string;
    /** Locomotion clip for the overworld map. */
    move: string;
  };
  /** Uniform scale applied to the scene graph. */
  scale: number;
  /** Lift above the ground plane (flying creatures hover). */
  yOffset: number;
}

const GROUND_CLIPS = {
  idle: "CharacterArmature|Idle",
  attack: "CharacterArmature|Bite_Front",
  hit: "CharacterArmature|HitRecieve",
  death: "CharacterArmature|Death",
  celebrate: "CharacterArmature|Dance",
  move: "CharacterArmature|Walk",
} as const;

const FLYING_CLIPS = {
  idle: "CharacterArmature|Flying_Idle",
  attack: "CharacterArmature|Headbutt",
  hit: "CharacterArmature|HitReact",
  death: "CharacterArmature|Death",
  celebrate: "CharacterArmature|Yes",
  move: "CharacterArmature|Fast_Flying",
} as const;

export const BESTIARY_3D: Record<BestiaryKey, Model3d> = {
  gloop: {
    file: "/models/gloop.glb",
    clips: GROUND_CLIPS,
    scale: 1.0,
    yOffset: 0,
  },
  "ember-imp": {
    file: "/models/ember-imp.glb",
    clips: FLYING_CLIPS,
    scale: 0.9,
    yOffset: 0.35,
  },
  "boulder-brute": {
    file: "/models/boulder-brute.glb",
    clips: FLYING_CLIPS,
    scale: 1.05,
    yOffset: 0.15,
  },
  "shadow-wisp": {
    file: "/models/shadow-wisp.glb",
    clips: FLYING_CLIPS,
    scale: 0.95,
    yOffset: 0.3,
  },
  "thorn-crawler": {
    file: "/models/thorn-crawler.glb",
    clips: GROUND_CLIPS,
    scale: 1.0,
    yOffset: 0,
  },
  "frost-fang": {
    file: "/models/frost-fang.glb",
    clips: GROUND_CLIPS,
    scale: 1.05,
    yOffset: 0,
  },
  "storm-eye": {
    file: "/models/storm-eye.glb",
    clips: FLYING_CLIPS,
    scale: 0.95,
    yOffset: 0.4,
  },
  "void-serpent": {
    file: "/models/void-serpent.glb",
    clips: FLYING_CLIPS,
    scale: 1.1, // boss presence without cropping the wings
    yOffset: 0.15,
  },
};

export const HERO_3D: Model3d = {
  file: "/models/hero.glb",
  clips: {
    ...GROUND_CLIPS,
    // The wizard "casts" with a jump lunge — reads better than a bite.
    attack: "CharacterArmature|Jump",
  },
  scale: 1.0,
  yOffset: 0,
};

export const ALL_MODEL_FILES = [
  ...Object.values(BESTIARY_3D).map((model) => model.file),
  HERO_3D.file,
];
