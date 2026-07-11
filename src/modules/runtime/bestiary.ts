/**
 * The built-in enemy roster for battle mode. Pure registry — safe to import
 * from zod schemas and server code; the SVG sprite components live in
 * `runtime/components/bestiary/`. All creatures are original QuestForge
 * designs (no third-party characters).
 */

export interface BestiaryEntry {
  /** Creator-facing label in the enemy picker. */
  label: string;
  /** Enemy display name when the creator doesn't set one. */
  defaultName: string;
  /** One-line flavor used as the picker hint. */
  flavor: string;
}

export const BESTIARY = {
  gloop: {
    label: "Gloop",
    defaultName: "Gloop the Slime",
    flavor: "A wobbly starter slime. Friendly-ish.",
  },
  "ember-imp": {
    label: "Ember Imp",
    defaultName: "Cinder",
    flavor: "Small, smug, and mildly flammable.",
  },
  "boulder-brute": {
    label: "Boulder Brute",
    defaultName: "Rumble",
    flavor: "A stack of rocks with opinions.",
  },
  "shadow-wisp": {
    label: "Shadow Wisp",
    defaultName: "Murk",
    flavor: "Mostly fog, part attitude.",
  },
  "thorn-crawler": {
    label: "Thorn Crawler",
    defaultName: "Bramble",
    flavor: "A tangle of vines on the move.",
  },
  "frost-fang": {
    label: "Frost Fang",
    defaultName: "Shiver",
    flavor: "Cold stare. Colder bite.",
  },
  "storm-eye": {
    label: "Storm Eye",
    defaultName: "Squall",
    flavor: "A tiny thundercloud with a grudge.",
  },
  "void-serpent": {
    label: "Void Serpent",
    defaultName: "Nyx",
    flavor: "Boss material. Bring your best streak.",
  },
} as const satisfies Record<string, BestiaryEntry>;

export type BestiaryKey = keyof typeof BESTIARY;

export const BESTIARY_KEYS = Object.keys(BESTIARY) as [
  BestiaryKey,
  ...BestiaryKey[],
];

export function bestiaryEntry(key: BestiaryKey): BestiaryEntry {
  return BESTIARY[key];
}
