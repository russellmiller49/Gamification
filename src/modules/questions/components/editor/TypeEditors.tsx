"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  RadioGroup,
  RadioGroupItem,
} from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  HotspotDraft,
  LabelingDraft,
  MatchingDraft,
  McqMultiDraft,
  McqSingleDraft,
  NumericDraft,
  OrderingDraft,
  ShortTextDraft,
  TrueFalseDraft,
} from "@/modules/questions/drafts";

/**
 * Per-type editor bodies. Controlled components: they render a draft and
 * report every change upward; validation happens at dialog submit.
 */

interface EditorProps<D> {
  draft: D;
  onChange: (draft: D) => void;
}

function CheckboxRow({
  id,
  checked,
  onChange,
  label,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 accent-primary"
      />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </div>
  );
}

// ---------------------------------------------------------------------------
// MCQ single
// ---------------------------------------------------------------------------

export function McqSingleEditor({ draft, onChange }: EditorProps<McqSingleDraft>) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        Options{" "}
        <span className="font-normal text-muted-foreground">
          (select the correct answer)
        </span>
      </legend>
      <RadioGroup
        value={String(draft.correctIndex)}
        onValueChange={(value) =>
          onChange({ ...draft, correctIndex: Number(value) })
        }
        className="space-y-2"
      >
        {draft.options.map((option, index) => (
          <div key={index} className="flex items-center gap-2">
            <RadioGroupItem
              value={String(index)}
              aria-label={`Mark option ${index + 1} as correct`}
            />
            <Input
              value={option.text}
              aria-label={`Option ${index + 1} text`}
              placeholder={`Option ${index + 1}`}
              onChange={(event) => {
                const options = [...draft.options];
                options[index] = { ...option, text: event.target.value };
                onChange({ ...draft, options });
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={draft.options.length <= 2}
              onClick={() => {
                const options = draft.options.filter((_, i) => i !== index);
                const correctIndex =
                  draft.correctIndex >= index && draft.correctIndex > 0
                    ? draft.correctIndex - 1
                    : draft.correctIndex;
                onChange({ ...draft, options, correctIndex });
              }}
            >
              Remove
            </Button>
          </div>
        ))}
      </RadioGroup>
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={draft.options.length >= 8}
          onClick={() =>
            onChange({ ...draft, options: [...draft.options, { text: "" }] })
          }
        >
          Add option
        </Button>
        <CheckboxRow
          id="mcq-single-shuffle"
          checked={draft.shuffleOptions}
          onChange={(shuffleOptions) => onChange({ ...draft, shuffleOptions })}
          label="Shuffle options for each learner"
        />
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// MCQ multi
// ---------------------------------------------------------------------------

export function McqMultiEditor({ draft, onChange }: EditorProps<McqMultiDraft>) {
  const toggleCorrect = (index: number, checked: boolean) => {
    const set = new Set(draft.correctIndexes);
    if (checked) {
      set.add(index);
    } else {
      set.delete(index);
    }
    onChange({ ...draft, correctIndexes: [...set].sort((a, b) => a - b) });
  };

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        Options{" "}
        <span className="font-normal text-muted-foreground">
          (check every correct answer)
        </span>
      </legend>
      {draft.options.map((option, index) => (
        <div key={index} className="flex items-center gap-2">
          <input
            type="checkbox"
            aria-label={`Mark option ${index + 1} as correct`}
            checked={draft.correctIndexes.includes(index)}
            onChange={(event) => toggleCorrect(index, event.target.checked)}
            className="size-4 accent-primary"
          />
          <Input
            value={option.text}
            aria-label={`Option ${index + 1} text`}
            placeholder={`Option ${index + 1}`}
            onChange={(event) => {
              const options = [...draft.options];
              options[index] = { ...option, text: event.target.value };
              onChange({ ...draft, options });
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={draft.options.length <= 2}
            onClick={() => {
              const options = draft.options.filter((_, i) => i !== index);
              const correctIndexes = draft.correctIndexes
                .filter((i) => i !== index)
                .map((i) => (i > index ? i - 1 : i));
              onChange({ ...draft, options, correctIndexes });
            }}
          >
            Remove
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={draft.options.length >= 10}
          onClick={() =>
            onChange({ ...draft, options: [...draft.options, { text: "" }] })
          }
        >
          Add option
        </Button>
        <div className="flex flex-col gap-1">
          <CheckboxRow
            id="mcq-multi-shuffle"
            checked={draft.shuffleOptions}
            onChange={(shuffleOptions) => onChange({ ...draft, shuffleOptions })}
            label="Shuffle options for each learner"
          />
          <CheckboxRow
            id="mcq-multi-partial"
            checked={draft.partialCredit}
            onChange={(partialCredit) => onChange({ ...draft, partialCredit })}
            label="Partial credit (wrong picks subtract)"
          />
        </div>
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// True / False
// ---------------------------------------------------------------------------

export function TrueFalseEditor({ draft, onChange }: EditorProps<TrueFalseDraft>) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="tf-true-label">Label for “true”</Label>
          <Input
            id="tf-true-label"
            value={draft.trueLabel}
            onChange={(event) =>
              onChange({ ...draft, trueLabel: event.target.value })
            }
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="tf-false-label">Label for “false”</Label>
          <Input
            id="tf-false-label"
            value={draft.falseLabel}
            onChange={(event) =>
              onChange({ ...draft, falseLabel: event.target.value })
            }
          />
        </div>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Correct answer</legend>
        <RadioGroup
          value={draft.correctValue ? "true" : "false"}
          onValueChange={(value) =>
            onChange({ ...draft, correctValue: value === "true" })
          }
          className="flex gap-6"
        >
          <div className="flex items-center gap-2">
            <RadioGroupItem value="true" id="tf-correct-true" />
            <Label htmlFor="tf-correct-true" className="font-normal">
              {draft.trueLabel || "True"}
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem value="false" id="tf-correct-false" />
            <Label htmlFor="tf-correct-false" className="font-normal">
              {draft.falseLabel || "False"}
            </Label>
          </div>
        </RadioGroup>
      </fieldset>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Numeric
// ---------------------------------------------------------------------------

export function NumericEditor({ draft, onChange }: EditorProps<NumericDraft>) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <Label htmlFor="numeric-value">Correct value</Label>
        <Input
          id="numeric-value"
          inputMode="decimal"
          placeholder="e.g. 9.81"
          value={draft.correctValue}
          onChange={(event) =>
            onChange({ ...draft, correctValue: event.target.value })
          }
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="numeric-unit">Unit label (optional)</Label>
        <Input
          id="numeric-unit"
          placeholder="e.g. m/s²"
          value={draft.unitLabel}
          onChange={(event) =>
            onChange({ ...draft, unitLabel: event.target.value })
          }
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="numeric-tolerance">Tolerance</Label>
        <Input
          id="numeric-tolerance"
          inputMode="decimal"
          value={draft.tolerance}
          onChange={(event) =>
            onChange({ ...draft, tolerance: event.target.value })
          }
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="numeric-tolerance-type">Tolerance type</Label>
        <Select
          value={draft.toleranceType}
          onValueChange={(value) =>
            onChange({
              ...draft,
              toleranceType: value === "percent" ? "percent" : "absolute",
            })
          }
        >
          <SelectTrigger id="numeric-tolerance-type" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="absolute">± absolute value</SelectItem>
            <SelectItem value="percent">± percent of the answer</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Short text
// ---------------------------------------------------------------------------

export function ShortTextEditor({ draft, onChange }: EditorProps<ShortTextDraft>) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        Accepted answers{" "}
        <span className="font-normal text-muted-foreground">
          (any one counts as correct)
        </span>
      </legend>
      {draft.acceptedAnswers.map((answer, index) => (
        <div key={index} className="flex items-center gap-2">
          <Input
            value={answer}
            aria-label={`Accepted answer ${index + 1}`}
            placeholder={`Accepted answer ${index + 1}`}
            onChange={(event) => {
              const acceptedAnswers = [...draft.acceptedAnswers];
              acceptedAnswers[index] = event.target.value;
              onChange({ ...draft, acceptedAnswers });
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={draft.acceptedAnswers.length <= 1}
            onClick={() =>
              onChange({
                ...draft,
                acceptedAnswers: draft.acceptedAnswers.filter(
                  (_, i) => i !== index,
                ),
              })
            }
          >
            Remove
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={draft.acceptedAnswers.length >= 20}
          onClick={() =>
            onChange({
              ...draft,
              acceptedAnswers: [...draft.acceptedAnswers, ""],
            })
          }
        >
          Add accepted answer
        </Button>
        <CheckboxRow
          id="short-text-case"
          checked={draft.caseSensitive}
          onChange={(caseSensitive) => onChange({ ...draft, caseSensitive })}
          label="Case sensitive"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Answers are compared with trimmed, whitespace-collapsed text.
      </p>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Ordering
// ---------------------------------------------------------------------------

export function OrderingEditor({ draft, onChange }: EditorProps<OrderingDraft>) {
  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= draft.items.length) {
      return;
    }
    const items = [...draft.items];
    const [item] = items.splice(index, 1);
    items.splice(target, 0, item!);
    onChange({ ...draft, items });
  };

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        Items in the CORRECT order{" "}
        <span className="font-normal text-muted-foreground">
          (learners see them shuffled)
        </span>
      </legend>
      {draft.items.map((item, index) => (
        <div key={index} className="flex items-center gap-2">
          <span className="w-6 text-right text-sm text-muted-foreground">
            {index + 1}.
          </span>
          <Input
            value={item.text}
            aria-label={`Item ${index + 1} text`}
            placeholder={`Item ${index + 1}`}
            onChange={(event) => {
              const items = [...draft.items];
              items[index] = { ...item, text: event.target.value };
              onChange({ ...draft, items });
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Move item ${index + 1} up`}
            disabled={index === 0}
            onClick={() => move(index, -1)}
          >
            ↑
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Move item ${index + 1} down`}
            disabled={index === draft.items.length - 1}
            onClick={() => move(index, 1)}
          >
            ↓
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={draft.items.length <= 2}
            onClick={() =>
              onChange({
                ...draft,
                items: draft.items.filter((_, i) => i !== index),
              })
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
        disabled={draft.items.length >= 10}
        onClick={() =>
          onChange({ ...draft, items: [...draft.items, { text: "" }] })
        }
      >
        Add item
      </Button>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

export function MatchingEditor({ draft, onChange }: EditorProps<MatchingDraft>) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        Matching pairs{" "}
        <span className="font-normal text-muted-foreground">
          (learners see the right column shuffled)
        </span>
      </legend>
      {draft.pairs.map((pair, index) => (
        <div key={index} className="flex items-center gap-2">
          <Input
            value={pair.left}
            aria-label={`Pair ${index + 1} left side`}
            placeholder="Prompt"
            onChange={(event) => {
              const pairs = [...draft.pairs];
              pairs[index] = { ...pair, left: event.target.value };
              onChange({ ...draft, pairs });
            }}
          />
          <span aria-hidden className="text-muted-foreground">
            →
          </span>
          <Input
            value={pair.right}
            aria-label={`Pair ${index + 1} right side`}
            placeholder="Match"
            onChange={(event) => {
              const pairs = [...draft.pairs];
              pairs[index] = { ...pair, right: event.target.value };
              onChange({ ...draft, pairs });
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={draft.pairs.length <= 2}
            onClick={() =>
              onChange({
                ...draft,
                pairs: draft.pairs.filter((_, i) => i !== index),
              })
            }
          >
            Remove
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={draft.pairs.length >= 10}
          onClick={() =>
            onChange({
              ...draft,
              pairs: [...draft.pairs, { left: "", right: "" }],
            })
          }
        >
          Add pair
        </Button>
        <CheckboxRow
          id="matching-partial"
          checked={draft.partialCredit}
          onChange={(partialCredit) => onChange({ ...draft, partialCredit })}
          label="Partial credit per correct pair"
        />
      </div>
    </fieldset>
  );
}

interface ImageEditorProps<D> extends EditorProps<D> {
  imageUrl: string | null;
}

function NeedsImageNotice() {
  return (
    <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
      Attach an image below first — this question type places its answer areas
      on the image.
    </p>
  );
}

export function HotspotEditor({
  draft,
  onChange,
  imageUrl,
}: ImageEditorProps<HotspotDraft>) {
  if (!imageUrl) {
    return <NeedsImageNotice />;
  }
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        Hotspot regions{" "}
        <span className="font-normal text-muted-foreground">
          (click the image to add a region; at least one must be correct)
        </span>
      </legend>
      <div className="relative inline-block max-w-full overflow-hidden rounded-lg border">
        {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URL */}
        <img
          src={imageUrl}
          alt="Question"
          className="block max-h-80 w-full cursor-crosshair object-contain"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const cx = ((event.clientX - rect.left) / rect.width) * 100;
            const cy = ((event.clientY - rect.top) / rect.height) * 100;
            const width = 20;
            const height = 20;
            onChange({
              ...draft,
              regions: [
                ...draft.regions,
                {
                  label: `Region ${draft.regions.length + 1}`,
                  x: Math.max(0, Math.min(100 - width, cx - width / 2)),
                  y: Math.max(0, Math.min(100 - height, cy - height / 2)),
                  width,
                  height,
                  correct: draft.regions.length === 0,
                },
              ],
            });
          }}
        />
        {draft.regions.map((region, index) => (
          <span
            key={index}
            aria-hidden
            className={`pointer-events-none absolute rounded border-2 ${
              region.correct
                ? "border-green-500 bg-green-500/20"
                : "border-red-500 bg-red-500/10"
            }`}
            style={{
              left: `${region.x}%`,
              top: `${region.y}%`,
              width: `${region.width}%`,
              height: `${region.height}%`,
            }}
          />
        ))}
      </div>
      <ul className="space-y-2">
        {draft.regions.map((region, index) => (
          <li key={index} className="flex flex-wrap items-center gap-2">
            <Input
              value={region.label}
              aria-label={`Region ${index + 1} label`}
              placeholder="Region label"
              className="max-w-xs"
              onChange={(event) => {
                const regions = [...draft.regions];
                regions[index] = { ...region, label: event.target.value };
                onChange({ ...draft, regions });
              }}
            />
            <CheckboxRow
              id={`hotspot-correct-${index}`}
              checked={region.correct}
              onChange={(correct) => {
                const regions = [...draft.regions];
                regions[index] = { ...region, correct };
                onChange({ ...draft, regions });
              }}
              label="Correct"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={draft.regions.length <= 1}
              onClick={() =>
                onChange({
                  ...draft,
                  regions: draft.regions.filter((_, i) => i !== index),
                })
              }
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

export function LabelingEditor({
  draft,
  onChange,
  imageUrl,
}: ImageEditorProps<LabelingDraft>) {
  if (!imageUrl) {
    return <NeedsImageNotice />;
  }
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        Labeling pins{" "}
        <span className="font-normal text-muted-foreground">
          (click the image to add a numbered pin; learners match labels to
          pins)
        </span>
      </legend>
      <div className="relative inline-block max-w-full overflow-hidden rounded-lg border">
        {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URL */}
        <img
          src={imageUrl}
          alt="Question"
          className="block max-h-80 w-full cursor-crosshair object-contain"
          onClick={(event) => {
            if (draft.pins.length >= 15) {
              return;
            }
            const rect = event.currentTarget.getBoundingClientRect();
            onChange({
              ...draft,
              pins: [
                ...draft.pins,
                {
                  label: `Label ${draft.pins.length + 1}`,
                  x: ((event.clientX - rect.left) / rect.width) * 100,
                  y: ((event.clientY - rect.top) / rect.height) * 100,
                },
              ],
            });
          }}
        />
        {draft.pins.map((pin, index) => (
          <span
            key={index}
            aria-hidden
            className="pointer-events-none absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-blue-600 text-xs font-bold text-white shadow"
            style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
          >
            {index + 1}
          </span>
        ))}
      </div>
      <ul className="space-y-2">
        {draft.pins.map((pin, index) => (
          <li key={index} className="flex items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
              {index + 1}
            </span>
            <Input
              value={pin.label}
              aria-label={`Pin ${index + 1} correct label`}
              placeholder="Correct label"
              className="max-w-xs"
              onChange={(event) => {
                const pins = [...draft.pins];
                pins[index] = { ...pin, label: event.target.value };
                onChange({ ...draft, pins });
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={draft.pins.length <= 2}
              onClick={() =>
                onChange({
                  ...draft,
                  pins: draft.pins.filter((_, i) => i !== index),
                })
              }
            >
              Remove
            </Button>
          </li>
        ))}
        <CheckboxRow
          id="labeling-partial"
          checked={draft.partialCredit}
          onChange={(partialCredit) => onChange({ ...draft, partialCredit })}
          label="Partial credit per correct pin"
        />
      </ul>
    </fieldset>
  );
}
