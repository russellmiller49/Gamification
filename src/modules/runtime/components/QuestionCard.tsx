"use client";

import { useState } from "react";

import { RichText } from "@/components/rich-text";
import type { RuntimeTheme } from "@/modules/games/themes";
import { parseDecimal } from "@/modules/questions/drafts";
import type { LearnerAnswer } from "@/modules/runtime/answers";
import type { AnswerReveal } from "@/modules/runtime/grading";
import type { PlayerQuestion } from "@/modules/runtime/player-view";

export interface FeedbackView {
  isCorrect: boolean;
  correctness: number;
  pointsAwarded: number;
  explanation: string | null;
  /** Null while retries remain — the answer stays secret. */
  reveal: AnswerReveal | null;
  canRetry: boolean;
  attemptsRemaining: number;
}

interface QuestionCardProps {
  question: PlayerQuestion;
  questTitle: string;
  index: number;
  total: number;
  feedback: FeedbackView | null;
  submitting: boolean;
  nextLabel: string;
  theme: RuntimeTheme;
  /** Battle 50/50: options struck out and disabled (MCQ_SINGLE only). */
  eliminatedOptionIds?: string[];
  /** Battle: a charged strike awaits — inputs lock, Submit hides. */
  awaitingAttack?: boolean;
  onSubmit: (answer: LearnerAnswer, meta: { hintUsed: boolean }) => void;
  onNext: () => void;
  onRetry: () => void;
}

const CHOICE_BASE =
  "flex w-full items-center gap-3 rounded-lg border px-4 py-3 text-left text-base outline-none transition-colors disabled:cursor-default focus-visible:ring-2 focus-visible:ring-ring";
const CHOICE_CORRECT =
  "border-2 border-green-600 bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100";
const CHOICE_WRONG =
  "border-2 border-red-600 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100";
const CHOICE_SELECTED = "border-2 border-foreground bg-muted";
const CHOICE_IDLE = "hover:bg-muted";

function choiceClass(state: "idle" | "selected" | "correct" | "wrong"): string {
  switch (state) {
    case "correct":
      return `${CHOICE_BASE} ${CHOICE_CORRECT}`;
    case "wrong":
      return `${CHOICE_BASE} ${CHOICE_WRONG}`;
    case "selected":
      return `${CHOICE_BASE} ${CHOICE_SELECTED}`;
    default:
      return `${CHOICE_BASE} ${CHOICE_IDLE}`;
  }
}

export function QuestionCard({
  question,
  questTitle,
  index,
  total,
  feedback,
  submitting,
  nextLabel,
  theme,
  eliminatedOptionIds = [],
  awaitingAttack = false,
  onSubmit,
  onNext,
  onRetry,
}: QuestionCardProps) {
  const content = question.content;
  // While a charged strike waits, the card behaves as answered (inputs
  // locked) even though feedback hasn't been revealed yet.
  const answered = feedback !== null || awaitingAttack;

  const [hintShown, setHintShown] = useState(false);
  const [single, setSingle] = useState<string | null>(null);
  const [multi, setMulti] = useState<string[]>([]);
  const [boolValue, setBoolValue] = useState<boolean | null>(null);
  const [numericText, setNumericText] = useState("");
  const [shortText, setShortText] = useState("");
  const [ordered, setOrdered] = useState<string[]>(() =>
    content.kind === "ORDERING" ? content.items.map((item) => item.id) : [],
  );
  const [matches, setMatches] = useState<Record<string, string>>({});
  // HOTSPOT: the learner's click in image percent (null until they click).
  const [hotspotClick, setHotspotClick] = useState<{ x: number; y: number } | null>(
    null,
  );
  // LABELING: pinId → labelId assignments.
  const [labelAssignments, setLabelAssignments] = useState<
    Record<string, string>
  >({});

  function buildAnswer(): LearnerAnswer | null {
    switch (content.kind) {
      case "MCQ_SINGLE":
        // A selection struck by 50/50 no longer counts as an answer.
        return single && !eliminatedOptionIds.includes(single)
          ? { selectedOptionId: single }
          : null;
      case "MCQ_MULTI":
        return multi.length > 0 ? { selectedOptionIds: multi } : null;
      case "TRUE_FALSE":
        return boolValue === null ? null : { value: boolValue };
      case "NUMERIC": {
        const value = parseDecimal(numericText);
        return Number.isFinite(value) ? { value } : null;
      }
      case "SHORT_TEXT":
        return shortText.trim().length > 0 ? { text: shortText } : null;
      case "ORDERING":
        return { orderedIds: ordered };
      case "MATCHING":
        return content.lefts.every((left) => matches[left.id])
          ? { matches }
          : null;
      case "HOTSPOT":
        return hotspotClick ? { x: hotspotClick.x, y: hotspotClick.y } : null;
      case "LABELING":
        return content.pins.every((pin) => labelAssignments[pin.pinId])
          ? { assignments: labelAssignments }
          : null;
    }
  }

  const draftAnswer = buildAnswer();

  function moveOrdered(position: number, delta: number) {
    const target = position + delta;
    if (target < 0 || target >= ordered.length) {
      return;
    }
    const next = [...ordered];
    const [id] = next.splice(position, 1);
    next.splice(target, 0, id!);
    setOrdered(next);
  }

  function renderBody() {
    switch (content.kind) {
      case "MCQ_SINGLE": {
        const reveal =
          feedback?.reveal?.kind === "MCQ_SINGLE" ? feedback.reveal : null;
        return (
          <div role="radiogroup" aria-label="Answer options" className="space-y-2">
            {content.options.map((option) => {
              const eliminated = eliminatedOptionIds.includes(option.id);
              const isSelected = option.id === single && !eliminated;
              let state: "idle" | "selected" | "correct" | "wrong" = isSelected
                ? "selected"
                : "idle";
              if (reveal) {
                if (option.id === reveal.correctOptionId) {
                  state = "correct";
                } else if (isSelected) {
                  state = "wrong";
                } else {
                  state = "idle";
                }
              }
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={answered || submitting || eliminated}
                  aria-label={
                    eliminated
                      ? `${option.text} — eliminated by 50/50`
                      : undefined
                  }
                  onClick={() => setSingle(option.id)}
                  className={`${choiceClass(state)} ${
                    eliminated ? "line-through opacity-40" : ""
                  }`}
                >
                  <span className="flex-1">{option.text}</span>
                  {state === "correct" ? <span aria-hidden>✓</span> : null}
                  {state === "wrong" ? <span aria-hidden>✕</span> : null}
                </button>
              );
            })}
          </div>
        );
      }

      case "MCQ_MULTI": {
        const reveal =
          feedback?.reveal?.kind === "MCQ_MULTI" ? feedback.reveal : null;
        return (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Select all that apply.</p>
            {content.options.map((option) => {
              const isSelected = multi.includes(option.id);
              let state: "idle" | "selected" | "correct" | "wrong" = isSelected
                ? "selected"
                : "idle";
              if (reveal) {
                if (reveal.correctOptionIds.includes(option.id)) {
                  state = "correct";
                } else if (isSelected) {
                  state = "wrong";
                } else {
                  state = "idle";
                }
              }
              return (
                <button
                  key={option.id}
                  type="button"
                  role="checkbox"
                  aria-checked={isSelected}
                  disabled={answered || submitting}
                  onClick={() =>
                    setMulti((previous) =>
                      previous.includes(option.id)
                        ? previous.filter((id) => id !== option.id)
                        : [...previous, option.id],
                    )
                  }
                  className={choiceClass(state)}
                >
                  <span
                    aria-hidden
                    className="flex size-5 items-center justify-center rounded border text-xs"
                  >
                    {isSelected ? "✓" : ""}
                  </span>
                  <span className="flex-1">{option.text}</span>
                </button>
              );
            })}
          </div>
        );
      }

      case "TRUE_FALSE": {
        const reveal =
          feedback?.reveal?.kind === "TRUE_FALSE" ? feedback.reveal : null;
        const items: { value: boolean; label: string }[] = [
          { value: true, label: content.trueLabel },
          { value: false, label: content.falseLabel },
        ];
        return (
          <div
            role="radiogroup"
            aria-label="Answer"
            className="grid gap-2 sm:grid-cols-2"
          >
            {items.map((item) => {
              const isSelected = boolValue === item.value;
              let state: "idle" | "selected" | "correct" | "wrong" = isSelected
                ? "selected"
                : "idle";
              if (reveal) {
                if (item.value === reveal.correctValue) {
                  state = "correct";
                } else if (isSelected) {
                  state = "wrong";
                }
              }
              return (
                <button
                  key={String(item.value)}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={answered || submitting}
                  onClick={() => setBoolValue(item.value)}
                  className={`${choiceClass(state)} justify-center text-lg font-medium`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        );
      }

      case "NUMERIC":
        return (
          <div className="flex items-center gap-2">
            <label htmlFor="numeric-answer" className="sr-only">
              Your answer
            </label>
            <input
              id="numeric-answer"
              inputMode="decimal"
              autoComplete="off"
              disabled={answered || submitting}
              value={numericText}
              onChange={(event) => setNumericText(event.target.value)}
              placeholder="Enter a number"
              className="h-11 w-full max-w-xs rounded-md border bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {content.unitLabel ? (
              <span className="text-sm text-muted-foreground">
                {content.unitLabel}
              </span>
            ) : null}
          </div>
        );

      case "SHORT_TEXT":
        return (
          <div>
            <label htmlFor="text-answer" className="sr-only">
              Your answer
            </label>
            <input
              id="text-answer"
              autoComplete="off"
              disabled={answered || submitting}
              value={shortText}
              onChange={(event) => setShortText(event.target.value)}
              placeholder="Type your answer"
              className="h-11 w-full rounded-md border bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        );

      case "ORDERING": {
        const reveal =
          feedback?.reveal?.kind === "ORDERING" ? feedback.reveal : null;
        const textById = new Map(
          content.items.map((item) => [item.id, item.text]),
        );
        return (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Arrange the items into the correct order.
            </p>
            <ol className="space-y-2">
              {ordered.map((id, position) => {
                const correctHere = reveal
                  ? reveal.correctOrder[position]?.id === id
                  : null;
                return (
                  <li
                    key={id}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                      correctHere === true
                        ? CHOICE_CORRECT
                        : correctHere === false
                          ? CHOICE_WRONG
                          : ""
                    }`}
                  >
                    <span className="w-6 text-right text-sm text-muted-foreground">
                      {position + 1}.
                    </span>
                    <span className="flex-1">{textById.get(id)}</span>
                    {!answered ? (
                      <>
                        <button
                          type="button"
                          aria-label={`Move "${textById.get(id)}" up`}
                          disabled={position === 0 || submitting}
                          onClick={() => moveOrdered(position, -1)}
                          className="rounded border px-2 py-1 text-sm hover:bg-muted disabled:opacity-40"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          aria-label={`Move "${textById.get(id)}" down`}
                          disabled={position === ordered.length - 1 || submitting}
                          onClick={() => moveOrdered(position, 1)}
                          className="rounded border px-2 py-1 text-sm hover:bg-muted disabled:opacity-40"
                        >
                          ↓
                        </button>
                      </>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </div>
        );
      }

      case "MATCHING": {
        const reveal =
          feedback?.reveal?.kind === "MATCHING" ? feedback.reveal : null;
        const rightText = new Map(
          content.rights.map((right) => [right.id, right.text]),
        );
        const chosenElsewhere = (leftId: string) =>
          new Set(
            Object.entries(matches)
              .filter(([key]) => key !== leftId)
              .map(([, value]) => value),
          );
        return (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Match each item with its partner.
            </p>
            {content.lefts.map((left) => {
              const chosen = matches[left.id] ?? "";
              const correctRightId = reveal
                ? (reveal.correctMatches.find((m) => m.leftId === left.id)
                    ?.rightId ?? null)
                : null;
              const isRowCorrect = reveal ? chosen === correctRightId : null;
              const taken = chosenElsewhere(left.id);
              return (
                <div
                  key={left.id}
                  className={`flex flex-col gap-1 rounded-lg border px-3 py-2 sm:flex-row sm:items-center sm:gap-3 ${
                    isRowCorrect === true
                      ? CHOICE_CORRECT
                      : isRowCorrect === false
                        ? CHOICE_WRONG
                        : ""
                  }`}
                >
                  <span className="flex-1 font-medium">{left.text}</span>
                  {answered ? (
                    <span className="text-sm">
                      {chosen ? rightText.get(chosen) : "—"}
                      {isRowCorrect === false && correctRightId ? (
                        <span className="ml-2 opacity-80">
                          (correct: {rightText.get(correctRightId)})
                        </span>
                      ) : null}
                    </span>
                  ) : (
                    <select
                      aria-label={`Match for ${left.text}`}
                      value={chosen}
                      disabled={submitting}
                      onChange={(event) =>
                        setMatches((previous) => ({
                          ...previous,
                          [left.id]: event.target.value,
                        }))
                      }
                      className="h-9 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="">Choose…</option>
                      {content.rights.map((right) => (
                        <option
                          key={right.id}
                          value={right.id}
                          disabled={taken.has(right.id)}
                        >
                          {right.text}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        );
      }
      case "HOTSPOT": {
        const reveal =
          feedback?.reveal?.kind === "HOTSPOT" ? feedback.reveal : null;
        return (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Click the correct spot on the image.
            </p>
            <div className="relative inline-block max-w-full overflow-hidden rounded-lg border">
              {question.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- signed storage URL
                <img
                  src={question.imageUrl}
                  alt={question.imageAlt ?? "Click the correct area"}
                  className={`block max-h-96 w-full object-contain ${answered ? "" : "cursor-crosshair"}`}
                  onClick={(event) => {
                    if (answered) {
                      return;
                    }
                    const rect = event.currentTarget.getBoundingClientRect();
                    setHotspotClick({
                      x: ((event.clientX - rect.left) / rect.width) * 100,
                      y: ((event.clientY - rect.top) / rect.height) * 100,
                    });
                  }}
                />
              ) : (
                <p className="p-4 text-sm text-muted-foreground">
                  This question is missing its image.
                </p>
              )}
              {hotspotClick ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-600 shadow"
                  style={{ left: `${hotspotClick.x}%`, top: `${hotspotClick.y}%` }}
                />
              ) : null}
              {/* After answering, outline the correct region(s). */}
              {reveal?.correctRegions.map((region, index) => (
                <span
                  key={index}
                  aria-hidden
                  className="pointer-events-none absolute rounded border-2 border-green-500 bg-green-500/20"
                  style={{
                    left: `${region.x}%`,
                    top: `${region.y}%`,
                    width: `${region.width}%`,
                    height: `${region.height}%`,
                  }}
                />
              ))}
            </div>
          </div>
        );
      }
      case "LABELING": {
        const reveal =
          feedback?.reveal?.kind === "LABELING" ? feedback.reveal : null;
        const labelText = new Map(
          content.labels.map((label) => [label.labelId, label.text]),
        );
        const correctLabelForPin = (pinId: string) =>
          reveal?.correctPins.find((p) => p.pinId === pinId)?.label ?? null;
        const chosenElsewhere = (pinId: string) =>
          new Set(
            Object.entries(labelAssignments)
              .filter(([key]) => key !== pinId)
              .map(([, value]) => value),
          );
        return (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Match each numbered pin to its label.
            </p>
            {question.imageUrl ? (
              <div className="relative inline-block max-w-full overflow-hidden rounded-lg border">
                {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URL */}
                <img
                  src={question.imageUrl}
                  alt={question.imageAlt ?? "Labeled diagram"}
                  className="block max-h-96 w-full object-contain"
                />
                {content.pins.map((pin, index) => (
                  <span
                    key={pin.pinId}
                    aria-hidden
                    className="pointer-events-none absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-blue-600 text-xs font-bold text-white shadow"
                    style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                  >
                    {index + 1}
                  </span>
                ))}
              </div>
            ) : null}
            <div className="space-y-2">
              {content.pins.map((pin, index) => {
                const chosen = labelAssignments[pin.pinId] ?? "";
                const correctLabel = correctLabelForPin(pin.pinId);
                const isRowCorrect = reveal
                  ? labelText.get(chosen) === correctLabel
                  : null;
                const taken = chosenElsewhere(pin.pinId);
                return (
                  <div
                    key={pin.pinId}
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${
                      isRowCorrect === true
                        ? CHOICE_CORRECT
                        : isRowCorrect === false
                          ? CHOICE_WRONG
                          : ""
                    }`}
                  >
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
                      {index + 1}
                    </span>
                    {answered ? (
                      <span className="text-sm">
                        {chosen ? labelText.get(chosen) : "—"}
                        {isRowCorrect === false && correctLabel ? (
                          <span className="ml-2 opacity-80">
                            (correct: {correctLabel})
                          </span>
                        ) : null}
                      </span>
                    ) : (
                      <select
                        aria-label={`Label for pin ${index + 1}`}
                        value={chosen}
                        disabled={submitting}
                        onChange={(event) =>
                          setLabelAssignments((previous) => ({
                            ...previous,
                            [pin.pinId]: event.target.value,
                          }))
                        }
                        className="h-9 flex-1 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <option value="">Choose…</option>
                        {content.labels.map((label) => (
                          <option
                            key={label.labelId}
                            value={label.labelId}
                            disabled={taken.has(label.labelId)}
                          >
                            {label.text}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      }
    }
  }

  function feedbackBanner() {
    if (!feedback) {
      return null;
    }
    const partial = !feedback.isCorrect && feedback.pointsAwarded > 0;
    const tone = feedback.isCorrect
      ? "bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100"
      : partial
        ? "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100"
        : "bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100";

    if (feedback.canRetry) {
      return (
        <div role="status" className={`space-y-1 rounded-lg p-4 ${tone}`}>
          <p className="font-semibold">
            Not quite — you have{" "}
            {feedback.attemptsRemaining === 1
              ? "one more try"
              : `${feedback.attemptsRemaining} tries left`}
            .
          </p>
        </div>
      );
    }

    const reveal = feedback.reveal;
    let correctSummary: string | null = null;
    if (!reveal) {
      correctSummary = null;
    } else if (reveal.kind === "NUMERIC") {
      correctSummary = `Correct answer: ${reveal.correctValue}${
        reveal.unitLabel ? ` ${reveal.unitLabel}` : ""
      }${
        reveal.tolerance > 0
          ? ` (± ${reveal.tolerance}${reveal.toleranceType === "percent" ? "%" : ""})`
          : ""
      }`;
    } else if (reveal && reveal.kind === "SHORT_TEXT") {
      const shown = reveal.acceptedAnswers.slice(0, 3).join(", ");
      correctSummary = `Accepted: ${shown}${reveal.acceptedAnswers.length > 3 ? ", …" : ""}`;
    } else if (reveal && reveal.kind === "ORDERING" && !feedback.isCorrect) {
      correctSummary = `Correct order: ${reveal.correctOrder
        .map((item) => item.text)
        .join(" → ")}`;
    } else if (reveal && reveal.kind === "HOTSPOT" && !feedback.isCorrect) {
      correctSummary = `Correct area: ${reveal.correctRegions
        .map((region) => region.label)
        .join(", ")}`;
    }

    return (
      <div role="status" className={`space-y-1 rounded-lg p-4 ${tone}`}>
        <p className="font-semibold">
          {feedback.isCorrect
            ? `Correct! +${feedback.pointsAwarded} points`
            : partial
              ? `Partly right — +${feedback.pointsAwarded} points`
              : "Not quite."}
        </p>
        {correctSummary ? <p className="text-sm">{correctSummary}</p> : null}
        {feedback.explanation ? (
          <RichText content={feedback.explanation} className="text-sm" />
        ) : null}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-xl space-y-5 rounded-2xl border bg-background/80 p-6 shadow-sm sm:p-8">
      <div className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {questTitle} · Question {index + 1} of {total}
        </p>
        <div className="text-xl font-semibold leading-snug">
          <RichText content={question.stem} />
        </div>
        {question.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived storage URL
          <img
            src={question.imageUrl}
            alt={question.imageAlt ?? ""}
            className="mt-2 max-h-80 w-full rounded-lg border object-contain"
          />
        ) : null}
        {question.audioUrl ? (
          <div className="mt-2 space-y-1">
            <audio
              src={question.audioUrl}
              controls
              preload="metadata"
              className="w-full"
            />
            {question.audioTranscript ? (
              <details className="rounded-lg border border-dashed bg-muted/40 p-2 text-sm">
                <summary className="cursor-pointer text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Transcript
                </summary>
                <p className="mt-1 whitespace-pre-wrap">
                  {question.audioTranscript}
                </p>
              </details>
            ) : null}
          </div>
        ) : null}
      </div>

      {renderBody()}

      {question.hint && !answered ? (
        hintShown ? (
          <div className="rounded-lg border border-dashed bg-muted/40 p-3">
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Hint
            </p>
            <RichText content={question.hint} className="text-sm" />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setHintShown(true)}
            className="text-sm font-medium underline underline-offset-4 opacity-80 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring"
          >
            Show hint
          </button>
        )
      ) : null}

      {feedbackBanner()}

      <div className="flex items-center justify-end gap-2">
        {awaitingAttack ? (
          <p className="text-sm font-semibold opacity-80">
            ⚡ Attack charged — unleash it!
          </p>
        ) : answered && feedback?.canRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className={`h-11 rounded-md px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 ${theme.accentClass}`}
            style={theme.accentStyle}
          >
            Try again
          </button>
        ) : answered ? (
          <button
            type="button"
            onClick={onNext}
            className={`h-11 rounded-md px-6 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 ${theme.accentClass}`}
            style={theme.accentStyle}
          >
            {nextLabel}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              const answer = buildAnswer();
              if (answer) {
                onSubmit(answer, { hintUsed: hintShown });
              }
            }}
            disabled={!draftAnswer || submitting}
            className={`h-11 rounded-md px-6 text-base font-semibold transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 ${theme.accentClass}`}
            style={theme.accentStyle}
          >
            {submitting ? "Checking…" : "Submit answer"}
          </button>
        )}
      </div>
    </div>
  );
}
