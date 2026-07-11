import type { GameDefinition } from "@/modules/publishing/definition";
import type {
  CompiledQuestion,
} from "@/modules/publishing/definition";
import type { QuestionTypeKey } from "@/modules/questions/content-schemas";

/**
 * The ONLY game shape ever serialized to a learner's browser. Derived from
 * GameDefinition with all grading data stripped:
 * - choice types lose correctOptionId(s)
 * - true/false loses correctValue, numeric loses value/tolerance
 * - short text loses acceptedAnswers
 * - ordering ships items SHUFFLED (stored order is the answer)
 * - matching ships lefts in authored order and rights shuffled, with
 *   independent ids so the pairing can't be read from the payload
 */

export interface PlayerOption {
  id: string;
  text: string;
}

export type PlayerQuestionContent =
  | { kind: "MCQ_SINGLE"; options: PlayerOption[] }
  | { kind: "MCQ_MULTI"; options: PlayerOption[] }
  | { kind: "TRUE_FALSE"; trueLabel: string; falseLabel: string }
  | { kind: "NUMERIC"; unitLabel: string }
  | { kind: "SHORT_TEXT" }
  | { kind: "ORDERING"; items: PlayerOption[] }
  | { kind: "MATCHING"; lefts: PlayerOption[]; rights: PlayerOption[] }
  // HOTSPOT: NO region geometry ships — the learner clicks, the server tests
  // membership. Only region count (for optional "N regions" hinting) leaks.
  | { kind: "HOTSPOT"; regionCount: number }
  // LABELING: pin positions ship (needed to render pins) but NOT which label
  // is correct. The label bank ships shuffled; the player assigns labels.
  | {
      kind: "LABELING";
      pins: { pinId: string; x: number; y: number }[];
      labels: { labelId: string; text: string }[];
    };

export interface PlayerQuestion {
  questionId: string;
  questionVersionId: string;
  versionNumber: number;
  type: QuestionTypeKey;
  stem: string;
  /** Deliberately available pre-answer — learners reveal it on demand. */
  hint: string | null;
  difficulty: number;
  points: number;
  /** Resolved to a signed URL by the runtime service when an image exists. */
  imageUrl: string | null;
  imageAlt: string | null;
  /** Set by the media resolver; used to key resolution. */
  imageAssetId: string | null;
  /** Attached audio (listening comprehension): resolved like images. */
  audioUrl: string | null;
  audioTranscript: string | null;
  audioAssetId: string | null;
  content: PlayerQuestionContent;
}

export interface PlayerActivity {
  id: string;
  type: "QUESTION";
  order: number;
  question: PlayerQuestion;
}

/** Battle-mode opponent — config only, contains no grading data. */
export interface PlayerEnemy {
  name: string | null;
  bestiaryKey: string | null;
  taunt: string | null;
  /** Boss framing: intro cinematic (when a file exists) + boss styling. */
  boss: boolean;
  imageAssetId: string | null;
  imageAlt: string | null;
  /** Resolved to a signed URL by the runtime service for custom art. */
  imageUrl: string | null;
}

/** Video lesson for a quest (URLs resolved at serve time). */
export interface PlayerVideo {
  videoUrl: string | null;
  videoAssetId: string;
  captionsUrl: string | null;
  captionsAssetId: string | null;
  transcript: string;
  /** Timestamp → which activity to surface (bound to a quest question). */
  checkpoints: { activityId: string; timeSeconds: number }[];
}

export interface PlayerQuest {
  id: string;
  title: string;
  description: string;
  order: number;
  xpReward: number;
  /** Correct answers that clear the quest early (null = answer everything). */
  requiredCorrect: number | null;
  /** Set when the creator configured an enemy (battle mode). */
  enemy: PlayerEnemy | null;
  /** Set when the quest has a video lesson (P6). */
  video: PlayerVideo | null;
  activities: PlayerActivity[];
}

export interface PlayerChapter {
  id: string;
  title: string;
  description: string;
  order: number;
  quests: PlayerQuest[];
}

export interface PlayerGameView {
  game: GameDefinition["game"] & {
    /** Signed URL for the quest-map image, resolved at serve time. */
    mapImageUrl?: string | null;
  };
  totals: GameDefinition["totals"];
  chapters: PlayerChapter[];
}

/**
 * Deterministic per-session shuffling: the same session always sees the same
 * order (stable across refreshes) while different sessions differ.
 */
export function seededShuffle<T>(items: T[], seedText: string): T[] {
  let seed = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    seed ^= seedText.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const random = () => {
    // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = result[i]!;
    result[i] = result[j]!;
    result[j] = a;
  }
  return result;
}

/**
 * Shuffle that never returns the input order (which, for ordering/matching,
 * IS the answer). Falls back to a rotation when the shuffle lands on the
 * identity permutation.
 */
function shuffleAvoidingIdentity<T extends { id: string }>(
  items: T[],
  seedText: string,
): T[] {
  const shuffled = seededShuffle(items, seedText);
  const isIdentity = shuffled.every((item, index) => item.id === items[index]!.id);
  if (isIdentity && items.length > 1) {
    return [...shuffled.slice(1), shuffled[0]!];
  }
  return shuffled;
}

function projectContent(
  question: CompiledQuestion,
  seed: string,
): PlayerQuestionContent {
  const content = question.content;
  switch (content.kind) {
    case "MCQ_SINGLE": {
      const options = content.options.map(({ id, text }) => ({ id, text }));
      return {
        kind: "MCQ_SINGLE",
        options: content.shuffleOptions
          ? seededShuffle(options, seed)
          : options,
      };
    }
    case "MCQ_MULTI": {
      const options = content.options.map(({ id, text }) => ({ id, text }));
      return {
        kind: "MCQ_MULTI",
        options: content.shuffleOptions
          ? seededShuffle(options, seed)
          : options,
      };
    }
    case "TRUE_FALSE":
      return {
        kind: "TRUE_FALSE",
        trueLabel: content.trueLabel,
        falseLabel: content.falseLabel,
      };
    case "NUMERIC":
      return { kind: "NUMERIC", unitLabel: content.unitLabel };
    case "SHORT_TEXT":
      return { kind: "SHORT_TEXT" };
    case "ORDERING":
      return {
        kind: "ORDERING",
        items: shuffleAvoidingIdentity(
          content.items.map(({ id, text }) => ({ id, text })),
          seed,
        ),
      };
    case "MATCHING":
      return {
        kind: "MATCHING",
        lefts: content.pairs.map((pair) => ({
          id: pair.leftId,
          text: pair.left,
        })),
        rights: shuffleAvoidingIdentity(
          content.pairs.map((pair) => ({ id: pair.rightId, text: pair.right })),
          seed,
        ),
      };
    case "HOTSPOT":
      // Region geometry IS the answer — never ships. Only the count.
      return { kind: "HOTSPOT", regionCount: content.regions.length };
    case "LABELING":
      return {
        kind: "LABELING",
        // Pin positions ship in authored order (needed to place markers);
        // the correct label per pin does NOT.
        pins: content.pins.map((pin) => ({
          pinId: pin.pinId,
          x: pin.x,
          y: pin.y,
        })),
        // The label bank ships shuffled so pin order can't leak the answer.
        labels: shuffleAvoidingIdentity(
          content.pins.map((pin) => ({ id: pin.labelId, text: pin.label })),
          seed,
        ).map(({ id, text }) => ({ labelId: id, text })),
      };
  }
}

export function toPlayerView(
  definition: GameDefinition,
  shuffleSeed: string,
): PlayerGameView {
  return {
    game: definition.game,
    totals: definition.totals,
    chapters: definition.chapters.map((chapter) => ({
      id: chapter.id,
      title: chapter.title,
      description: chapter.description,
      order: chapter.order,
      quests: chapter.quests.map((quest) => ({
        id: quest.id,
        title: quest.title,
        description: quest.description,
        order: quest.order,
        xpReward: quest.xpReward,
        requiredCorrect: quest.encounter.requiredCorrect,
        enemy: quest.encounter.enemy
          ? {
              name: quest.encounter.enemy.name,
              bestiaryKey: quest.encounter.enemy.bestiaryKey,
              taunt: quest.encounter.enemy.taunt,
              boss: quest.encounter.enemy.boss,
              imageAssetId: quest.encounter.enemy.image?.assetId ?? null,
              imageAlt: quest.encounter.enemy.image?.altText ?? null,
              imageUrl: null,
            }
          : null,
        video: quest.video
          ? {
              videoUrl: null,
              videoAssetId: quest.video.assetId,
              captionsUrl: null,
              captionsAssetId: quest.video.captionsAssetId,
              transcript: quest.video.transcript,
              checkpoints: quest.video.checkpoints.map((cp) => ({
                activityId: cp.activityId,
                timeSeconds: cp.timeSeconds,
              })),
            }
          : null,
        activities: quest.activities.map((activity) => ({
          id: activity.id,
          type: activity.type,
          order: activity.order,
          question: {
            questionId: activity.question.questionId,
            questionVersionId: activity.question.questionVersionId,
            versionNumber: activity.question.versionNumber,
            type: activity.question.type,
            stem: activity.question.stem,
            hint: activity.question.hint,
            difficulty: activity.question.difficulty,
            points: activity.question.points,
            imageUrl: null,
            imageAlt: activity.question.image?.altText ?? null,
            imageAssetId: activity.question.image?.assetId ?? null,
            audioUrl: null,
            audioTranscript: activity.question.audio?.transcript ?? null,
            audioAssetId: activity.question.audio?.assetId ?? null,
            content: projectContent(
              activity.question,
              `${shuffleSeed}:${activity.id}`,
            ),
          },
        })),
      })),
    })),
  };
}
