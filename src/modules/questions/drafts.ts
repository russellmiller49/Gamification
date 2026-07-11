import type {
  QuestionContent,
  QuestionTypeKey,
} from "@/modules/questions/content-schemas";

/**
 * Editor draft shapes: what the per-type editors hold while the creator is
 * typing. Deliberately looser than the author schemas (numbers live as
 * strings until submit) so partially-filled states are representable. The
 * dialog converts draft → author payload at submit and lets Zod report
 * anything invalid.
 */

export interface McqSingleDraft {
  kind: "MCQ_SINGLE";
  options: { id?: string; text: string }[];
  correctIndex: number;
  shuffleOptions: boolean;
}

export interface McqMultiDraft {
  kind: "MCQ_MULTI";
  options: { id?: string; text: string }[];
  correctIndexes: number[];
  shuffleOptions: boolean;
  partialCredit: boolean;
}

export interface TrueFalseDraft {
  kind: "TRUE_FALSE";
  correctValue: boolean;
  trueLabel: string;
  falseLabel: string;
}

export interface NumericDraft {
  kind: "NUMERIC";
  correctValue: string;
  tolerance: string;
  toleranceType: "absolute" | "percent";
  unitLabel: string;
}

export interface ShortTextDraft {
  kind: "SHORT_TEXT";
  acceptedAnswers: string[];
  caseSensitive: boolean;
}

export interface OrderingDraft {
  kind: "ORDERING";
  items: { id?: string; text: string }[];
}

export interface MatchingDraft {
  kind: "MATCHING";
  pairs: { leftId?: string; rightId?: string; left: string; right: string }[];
  partialCredit: boolean;
}

export interface HotspotRegionDraft {
  id?: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  correct: boolean;
}

export interface HotspotDraft {
  kind: "HOTSPOT";
  regions: HotspotRegionDraft[];
}

export interface LabelPinDraft {
  pinId?: string;
  labelId?: string;
  label: string;
  x: number;
  y: number;
}

export interface LabelingDraft {
  kind: "LABELING";
  pins: LabelPinDraft[];
  partialCredit: boolean;
}

export type EditorDraft =
  | McqSingleDraft
  | McqMultiDraft
  | TrueFalseDraft
  | NumericDraft
  | ShortTextDraft
  | OrderingDraft
  | MatchingDraft
  | HotspotDraft
  | LabelingDraft;

/** Parse a decimal that may use a comma separator; empty → NaN. */
export function parseDecimal(input: string): number {
  const cleaned = input.trim().replace(",", ".");
  if (cleaned.length === 0) {
    return Number.NaN;
  }
  return Number(cleaned);
}

export function emptyDraft(kind: QuestionTypeKey): EditorDraft {
  switch (kind) {
    case "MCQ_SINGLE":
      return {
        kind,
        options: [{ text: "" }, { text: "" }, { text: "" }, { text: "" }],
        correctIndex: 0,
        shuffleOptions: true,
      };
    case "MCQ_MULTI":
      return {
        kind,
        options: [{ text: "" }, { text: "" }, { text: "" }, { text: "" }],
        correctIndexes: [],
        shuffleOptions: true,
        partialCredit: false,
      };
    case "TRUE_FALSE":
      return { kind, correctValue: true, trueLabel: "True", falseLabel: "False" };
    case "NUMERIC":
      return {
        kind,
        correctValue: "",
        tolerance: "0",
        toleranceType: "absolute",
        unitLabel: "",
      };
    case "SHORT_TEXT":
      return { kind, acceptedAnswers: [""], caseSensitive: false };
    case "ORDERING":
      return { kind, items: [{ text: "" }, { text: "" }, { text: "" }] };
    case "MATCHING":
      return {
        kind,
        pairs: [
          { left: "", right: "" },
          { left: "", right: "" },
          { left: "", right: "" },
        ],
        partialCredit: true,
      };
    case "HOTSPOT":
      return {
        kind,
        regions: [
          { label: "Region 1", x: 35, y: 35, width: 30, height: 30, correct: true },
        ],
      };
    case "LABELING":
      return {
        kind,
        pins: [
          { label: "Label 1", x: 30, y: 40 },
          { label: "Label 2", x: 65, y: 55 },
        ],
        partialCredit: true,
      };
  }
}

export function draftFromContent(content: QuestionContent): EditorDraft {
  switch (content.kind) {
    case "MCQ_SINGLE":
      return {
        kind: "MCQ_SINGLE",
        options: content.options.map((o) => ({ id: o.id, text: o.text })),
        correctIndex: Math.max(
          0,
          content.options.findIndex((o) => o.id === content.correctOptionId),
        ),
        shuffleOptions: content.shuffleOptions,
      };
    case "MCQ_MULTI":
      return {
        kind: "MCQ_MULTI",
        options: content.options.map((o) => ({ id: o.id, text: o.text })),
        correctIndexes: content.options
          .map((option, index) =>
            content.correctOptionIds.includes(option.id) ? index : -1,
          )
          .filter((index) => index >= 0),
        shuffleOptions: content.shuffleOptions,
        partialCredit: content.partialCredit,
      };
    case "TRUE_FALSE":
      return {
        kind: "TRUE_FALSE",
        correctValue: content.correctValue,
        trueLabel: content.trueLabel,
        falseLabel: content.falseLabel,
      };
    case "NUMERIC":
      return {
        kind: "NUMERIC",
        correctValue: String(content.correctValue),
        tolerance: String(content.tolerance),
        toleranceType: content.toleranceType,
        unitLabel: content.unitLabel,
      };
    case "SHORT_TEXT":
      return {
        kind: "SHORT_TEXT",
        acceptedAnswers: [...content.acceptedAnswers],
        caseSensitive: content.caseSensitive,
      };
    case "ORDERING":
      return {
        kind: "ORDERING",
        items: content.items.map((item) => ({ id: item.id, text: item.text })),
      };
    case "MATCHING":
      return {
        kind: "MATCHING",
        pairs: content.pairs.map((pair) => ({
          leftId: pair.leftId,
          rightId: pair.rightId,
          left: pair.left,
          right: pair.right,
        })),
        partialCredit: content.partialCredit,
      };
    case "HOTSPOT":
      return {
        kind: "HOTSPOT",
        regions: content.regions.map((region) => ({
          id: region.id,
          label: region.label,
          x: region.x,
          y: region.y,
          width: region.width,
          height: region.height,
          correct: region.correct,
        })),
      };
    case "LABELING":
      return {
        kind: "LABELING",
        pins: content.pins.map((pin) => ({
          pinId: pin.pinId,
          labelId: pin.labelId,
          label: pin.label,
          x: pin.x,
          y: pin.y,
        })),
        partialCredit: content.partialCredit,
      };
  }
}

/**
 * Draft → author payload (the shape createQuestionSchema expects). Numeric
 * strings become numbers here; Zod produces the human-readable errors.
 */
export function draftToAuthorPayload(draft: EditorDraft): unknown {
  switch (draft.kind) {
    case "MCQ_SINGLE":
      return {
        kind: draft.kind,
        options: draft.options,
        correctIndex: draft.correctIndex,
        shuffleOptions: draft.shuffleOptions,
      };
    case "MCQ_MULTI":
      return {
        kind: draft.kind,
        options: draft.options,
        correctIndexes: draft.correctIndexes,
        shuffleOptions: draft.shuffleOptions,
        partialCredit: draft.partialCredit,
      };
    case "TRUE_FALSE":
      return { ...draft };
    case "NUMERIC":
      return {
        kind: draft.kind,
        correctValue: parseDecimal(draft.correctValue),
        tolerance: parseDecimal(draft.tolerance || "0"),
        toleranceType: draft.toleranceType,
        unitLabel: draft.unitLabel,
      };
    case "SHORT_TEXT":
      return {
        kind: draft.kind,
        acceptedAnswers: draft.acceptedAnswers.filter(
          (answer) => answer.trim().length > 0,
        ),
        caseSensitive: draft.caseSensitive,
      };
    case "ORDERING":
      return { kind: draft.kind, items: draft.items };
    case "MATCHING":
      return {
        kind: draft.kind,
        pairs: draft.pairs,
        partialCredit: draft.partialCredit,
      };
    case "HOTSPOT":
      return { kind: draft.kind, regions: draft.regions };
    case "LABELING":
      return {
        kind: draft.kind,
        pins: draft.pins,
        partialCredit: draft.partialCredit,
      };
  }
}
