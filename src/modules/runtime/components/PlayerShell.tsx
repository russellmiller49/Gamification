"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import type { Mechanics } from "@/modules/games/customization";
import { levelForXp } from "@/modules/games/customization";
import type { RuntimeTheme } from "@/modules/games/themes";
import type { GameDefinition } from "@/modules/publishing/definition";
import type { LearnerAnswer } from "@/modules/runtime/answers";
import { gradeAnswer } from "@/modules/runtime/grading";
import {
  allQuestsSatisfied,
  computeQuestStates,
  fullPlan,
  rollupAttempts,
  type QuestState,
} from "@/modules/runtime/plan";
import type {
  PlayerGameView,
  PlayerQuestion,
} from "@/modules/runtime/player-view";
import { toPlayerView } from "@/modules/runtime/player-view";
import { CompletionScreen } from "@/modules/runtime/components/CompletionScreen";
import { QuestDoneScreen } from "@/modules/runtime/components/QuestDoneScreen";
import { QuestMap } from "@/modules/runtime/components/QuestMap";
import {
  QuestionCard,
  type FeedbackView,
} from "@/modules/runtime/components/QuestionCard";
import { StartScreen } from "@/modules/runtime/components/StartScreen";

interface PlayItem {
  activityNodeId: string;
  questId: string;
  questTitle: string;
  question: PlayerQuestion;
}

interface PlayerShellProps {
  mode: "live" | "preview";
  /** Live: the published slug. Preview: any stable key (gameId). */
  slug: string;
  intro: {
    title: string;
    description: string;
    subject: string;
    audience: string;
    totals: { activities: number; maxScore: number; maxXp: number };
  };
  theme: RuntimeTheme;
  mechanics: Mechanics;
  embed?: boolean;
  /** Preview only: the full draft definition (contains answers — creator page). */
  previewDefinition?: GameDefinition;
  /** Preview only: pre-built player view with resolved image URLs. */
  previewView?: PlayerGameView;
}

type Phase = "loading" | "start" | "map" | "playing" | "questDone" | "complete";

interface QuestDoneInfo {
  questId: string;
  title: string;
  xpAwarded: number;
}

const FOCUS_THEME: RuntimeTheme = {
  shellClass: "bg-white text-zinc-900",
  shellStyle: undefined,
  accentClass: "bg-zinc-900 text-white",
  accentStyle: undefined,
  xpLabel: "Points",
  completionMessage: "Session complete",
};

export function PlayerShell({
  mode,
  slug,
  intro,
  theme,
  mechanics,
  embed = false,
  previewDefinition,
  previewView,
}: PlayerShellProps) {
  const storageKey = `qf:session:${slug}`;
  const focusStorageKey = `${storageKey}:focus`;

  const [phase, setPhase] = useState<Phase>(
    mode === "preview" ? "start" : "loading",
  );
  const [focusMode, setFocusMode] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [playerView, setPlayerView] = useState<PlayerGameView | null>(
    mode === "preview"
      ? (previewView ??
        (previewDefinition ? toPlayerView(previewDefinition, "preview") : null))
      : null,
  );
  const [questStates, setQuestStates] = useState<QuestState[]>([]);
  const [score, setScore] = useState(0);
  const [xpEarned, setXpEarned] = useState(0);
  const [completed, setCompleted] = useState(false);
  /** RESOLVED nodes (correct, or out of attempts). Unresolved reappear. */
  const [resolvedIds, setResolvedIds] = useState<Set<string>>(new Set());
  // Preview grading needs the running attempt list to recompute quest states.
  const [previewResponses, setPreviewResponses] = useState<
    { activityNodeId: string; isCorrect: boolean }[]
  >([]);
  const [currentQuestId, setCurrentQuestId] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackView | null>(null);
  const [pendingQuestDone, setPendingQuestDone] = useState<QuestDoneInfo | null>(
    null,
  );
  const [questDone, setQuestDone] = useState<QuestDoneInfo | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [starting, setStarting] = useState(false);

  // One idempotency key per submission attempt: reused across network retries,
  // regenerated when the learner moves on or retries the question.
  const idempotencyKeyRef = useRef<string | null>(null);
  const questionShownAtRef = useRef<number | null>(null);

  const effectiveTheme = focusMode ? FOCUS_THEME : theme;

  const questList = useMemo(
    () =>
      playerView
        ? playerView.chapters.flatMap((chapter) =>
            chapter.quests.map((quest) => ({
              quest,
              chapterTitle: chapter.title,
            })),
          )
        : [],
    [playerView],
  );

  const allItems: PlayItem[] = useMemo(
    () =>
      questList.flatMap((entry) =>
        entry.quest.activities.map((activity) => ({
          activityNodeId: activity.id,
          questId: entry.quest.id,
          questTitle: `${entry.chapterTitle} — ${entry.quest.title}`,
          question: activity.question,
        })),
      ),
    [questList],
  );

  const currentItems: PlayItem[] = useMemo(() => {
    if (focusMode) {
      return allItems;
    }
    return allItems.filter((item) => item.questId === currentQuestId);
  }, [allItems, focusMode, currentQuestId]);

  const plannedMaxScore = useMemo(
    () =>
      allItems.reduce((sum, item) => sum + item.question.points, 0),
    [allItems],
  );
  const correctCount = questStates.reduce((sum, s) => sum + s.correct, 0);
  const level = levelForXp(mechanics, xpEarned);

  const enterQuest = useCallback(
    (questId: string, items: PlayItem[], resolved: Set<string>) => {
      const questItems = items.filter((item) => item.questId === questId);
      const firstUnresolved = questItems.findIndex(
        (item) => !resolved.has(item.activityNodeId),
      );
      setCurrentQuestId(questId);
      setCurrentIndex(Math.max(0, firstUnresolved));
      setFeedback(null);
      setPendingQuestDone(null);
      idempotencyKeyRef.current = null;
      questionShownAtRef.current = Date.now();
      setPhase("playing");
    },
    [],
  );

  /** Land on the right screen given fresh state. */
  const landAfterLoad = useCallback(
    (
      view: PlayerGameView,
      isCompleted: boolean,
      resolved: Set<string>,
      focus: boolean,
    ) => {
      if (isCompleted) {
        setPhase("complete");
        return;
      }
      const items: PlayItem[] = view.chapters.flatMap((chapter) =>
        chapter.quests.flatMap((quest) =>
          quest.activities.map((activity) => ({
            activityNodeId: activity.id,
            questId: quest.id,
            questTitle: `${chapter.title} — ${quest.title}`,
            question: activity.question,
          })),
        ),
      );
      const quests = view.chapters.flatMap((chapter) => chapter.quests);
      if (focus || quests.length === 1) {
        const first = items.findIndex(
          (item) => !resolved.has(item.activityNodeId),
        );
        setCurrentQuestId(focus ? null : (quests[0]?.id ?? null));
        setCurrentIndex(Math.max(0, first));
        idempotencyKeyRef.current = null;
        questionShownAtRef.current = Date.now();
        setPhase("playing");
        return;
      }
      setPhase("map");
    },
    [],
  );

  const applySessionPayload = useCallback(
    (
      payload: {
        sessionId: string;
        playerView: PlayerGameView;
        progress: {
          score: number;
          xpEarned: number;
          completed: boolean;
          questStates: QuestState[];
          answered: { activityNodeId: string; resolved: boolean }[];
        };
      },
      focus: boolean,
    ) => {
      const resolved = new Set(
        payload.progress.answered
          .filter((a) => a.resolved)
          .map((a) => a.activityNodeId),
      );
      setSessionId(payload.sessionId);
      setPlayerView(payload.playerView);
      setQuestStates(payload.progress.questStates);
      setScore(payload.progress.score);
      setXpEarned(payload.progress.xpEarned);
      setCompleted(payload.progress.completed);
      setResolvedIds(resolved);
      setFeedback(null);
      setPendingQuestDone(null);
      idempotencyKeyRef.current = null;
      questionShownAtRef.current = Date.now();
      landAfterLoad(payload.playerView, payload.progress.completed, resolved, focus);
    },
    [landAfterLoad],
  );

  // Live mode: try to resume a stored session on mount.
  useEffect(() => {
    if (mode !== "live") {
      return;
    }
    let cancelled = false;
    const resume = async () => {
      const stored = window.localStorage.getItem(storageKey);
      if (!stored) {
        return null;
      }
      try {
        const response = await fetch(`/api/play/sessions/${stored}`);
        if (!response.ok) {
          return null;
        }
        return await response.json();
      } catch {
        return null;
      }
    };
    void resume().then((payload) => {
      if (cancelled) {
        return;
      }
      if (payload) {
        const focus = window.localStorage.getItem(focusStorageKey) === "1";
        setFocusMode(focus);
        applySessionPayload(payload, focus);
      } else {
        window.localStorage.removeItem(storageKey);
        window.localStorage.removeItem(focusStorageKey);
        setPhase("start");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [mode, storageKey, focusStorageKey, applySessionPayload]);

  async function handleStart(
    displayName: string,
    options: { focusMode: boolean },
  ) {
    const focus = mechanics.focusModeEnabled && options.focusMode;
    setFocusMode(focus);

    if (mode === "preview") {
      if (!previewDefinition || !playerView) {
        return;
      }
      const states = computeQuestStates(
        previewDefinition,
        fullPlan(previewDefinition),
        [],
      );
      setQuestStates(states);
      questionShownAtRef.current = Date.now();
      landAfterLoad(playerView, false, new Set(), focus);
      return;
    }
    setStarting(true);
    try {
      const response = await fetch(`/api/play/${slug}/sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(displayName.length > 0 ? { displayName } : {}),
      });
      if (!response.ok) {
        toast.error("Could not start the game. Please try again.");
        return;
      }
      const payload = await response.json();
      window.localStorage.setItem(storageKey, payload.sessionId);
      window.localStorage.setItem(focusStorageKey, focus ? "1" : "0");
      applySessionPayload(payload, focus);
    } catch {
      toast.error("Connection problem. Please try again.");
    } finally {
      setStarting(false);
    }
  }

  async function handleSubmit(
    answer: LearnerAnswer,
    meta: { hintUsed: boolean },
  ) {
    const item = currentItems[currentIndex];
    if (!item || submitting) {
      return;
    }

    if (mode === "preview") {
      if (!previewDefinition) {
        return;
      }
      const node = previewDefinition.chapters
        .flatMap((chapter) => chapter.quests)
        .flatMap((quest) => quest.activities)
        .find((activity) => activity.id === item.activityNodeId);
      const questNode = previewDefinition.chapters
        .flatMap((chapter) => chapter.quests)
        .find((quest) => quest.id === item.questId);
      if (!node || !questNode) {
        return;
      }
      const grade = gradeAnswer(node.question.content, answer, node.question.points);
      if (!grade.valid) {
        toast.error(grade.reason);
        return;
      }
      const plan = fullPlan(previewDefinition);
      const nextResponses = [
        ...previewResponses,
        { activityNodeId: item.activityNodeId, isCorrect: grade.isCorrect },
      ];
      const statesBefore = computeQuestStates(
        previewDefinition,
        plan,
        previewResponses,
      );
      const statesAfter = computeQuestStates(
        previewDefinition,
        plan,
        nextResponses,
      );
      const wasSatisfied = statesBefore.find(
        (s) => s.questId === item.questId,
      )?.satisfied;
      const isSatisfied = statesAfter.find(
        (s) => s.questId === item.questId,
      )?.satisfied;
      const becameSatisfied = !wasSatisfied && Boolean(isSatisfied);

      const attempts =
        (rollupAttempts(nextResponses).get(item.activityNodeId)?.attempts ?? 1);
      const maxAttempts = questNode.encounter.maxAttempts;
      const canRetry =
        !grade.isCorrect && attempts < maxAttempts && !isSatisfied;
      const firstAttempt = attempts === 1;
      const awarded = firstAttempt ? grade.pointsAwarded : 0;

      setPreviewResponses(nextResponses);
      setQuestStates(statesAfter);
      setScore((previous) => previous + awarded);
      if (becameSatisfied) {
        setXpEarned((previous) => previous + questNode.xpReward);
        if (!focusMode) {
          setPendingQuestDone({
            questId: item.questId,
            title: questNode.title,
            xpAwarded: questNode.xpReward,
          });
        }
      }
      setCompleted(allQuestsSatisfied(statesAfter));
      if (grade.isCorrect || !canRetry) {
        setResolvedIds((previous) =>
          new Set(previous).add(item.activityNodeId),
        );
      }
      setFeedback({
        isCorrect: grade.isCorrect,
        correctness: grade.correctness,
        pointsAwarded: awarded,
        explanation: canRetry ? null : node.question.explanation,
        reveal: canRetry ? null : grade.reveal,
        canRetry,
        attemptsRemaining: Math.max(0, maxAttempts - attempts),
      });
      return;
    }

    if (!sessionId) {
      return;
    }
    setSubmitting(true);
    idempotencyKeyRef.current ??= crypto.randomUUID();
    const shownAt = questionShownAtRef.current ?? Date.now();
    try {
      const response = await fetch(`/api/play/sessions/${sessionId}/responses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: idempotencyKeyRef.current,
          activityNodeId: item.activityNodeId,
          questionVersionId: item.question.questionVersionId,
          answer,
          responseTimeMs: Math.max(1, Date.now() - shownAt),
          hintUsed: meta.hintUsed,
        }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        const code = body?.error?.code as string | undefined;
        if (code === "VERSION_MISMATCH") {
          toast.error("This game was updated. Starting a fresh session.");
          window.localStorage.removeItem(storageKey);
          setPhase("start");
        } else if (code === "ALREADY_ANSWERED" || code === "SESSION_COMPLETED") {
          const stateResponse = await fetch(`/api/play/sessions/${sessionId}`);
          if (stateResponse.ok) {
            applySessionPayload(await stateResponse.json(), focusMode);
          }
        } else if (code === "UNPROCESSABLE") {
          toast.error(body?.error?.message ?? "That answer wasn't valid.");
        } else {
          toast.error("Could not save your answer. Please try again.");
        }
        return;
      }

      const result = await response.json();
      setQuestStates(result.progress.questStates);
      setScore(result.progress.score);
      setXpEarned(result.progress.xpEarned);
      setCompleted(result.progress.completed);
      if (!result.canRetry) {
        setResolvedIds((previous) =>
          new Set(previous).add(item.activityNodeId),
        );
      }
      if (!focusMode) {
        setPendingQuestDone(result.questJustSatisfied);
      }
      setFeedback({
        isCorrect: result.isCorrect,
        correctness: result.correctness,
        pointsAwarded: result.pointsAwarded,
        explanation: result.explanation,
        reveal: result.reveal,
        canRetry: result.canRetry,
        attemptsRemaining: result.attemptsRemaining,
      });
    } catch {
      toast.error("Connection problem — your answer wasn't saved. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleRetry() {
    setFeedback(null);
    idempotencyKeyRef.current = null;
    questionShownAtRef.current = Date.now();
    setRetryNonce((nonce) => nonce + 1);
  }

  function handleNext() {
    setFeedback(null);
    idempotencyKeyRef.current = null;
    questionShownAtRef.current = Date.now();

    if (pendingQuestDone) {
      setQuestDone(pendingQuestDone);
      setPendingQuestDone(null);
      setPhase("questDone");
      if (mode === "live" && completed) {
        window.localStorage.removeItem(storageKey);
      }
      return;
    }

    if (completed) {
      setPhase("complete");
      if (mode === "live") {
        window.localStorage.removeItem(storageKey);
      }
      return;
    }

    const nextIndex = currentItems.findIndex(
      (item, index) =>
        index > currentIndex && !resolvedIds.has(item.activityNodeId),
    );
    if (nextIndex >= 0) {
      setCurrentIndex(nextIndex);
      return;
    }
    const anyUnresolved = currentItems.findIndex(
      (item) => !resolvedIds.has(item.activityNodeId),
    );
    if (anyUnresolved >= 0) {
      setCurrentIndex(anyUnresolved);
      return;
    }
    // Quest exhausted but game continues.
    setPhase(focusMode || questList.length === 1 ? "complete" : "map");
  }

  function handleQuestDoneContinue() {
    setQuestDone(null);
    if (completed || questList.length === 1) {
      setPhase("complete");
      return;
    }
    setPhase("map");
  }

  function handleReplay() {
    if (mode === "live") {
      window.localStorage.removeItem(storageKey);
      window.localStorage.removeItem(focusStorageKey);
      setSessionId(null);
    }
    setResolvedIds(new Set());
    setPreviewResponses([]);
    setQuestStates([]);
    setScore(0);
    setXpEarned(0);
    setCompleted(false);
    setFocusMode(false);
    setCurrentQuestId(null);
    setCurrentIndex(0);
    setFeedback(null);
    setPendingQuestDone(null);
    setQuestDone(null);
    setPhase("start");
  }

  const currentItem = currentItems[currentIndex];
  const currentQuestState =
    questStates.find((state) => state.questId === currentItem?.questId) ?? null;
  const progressCurrent = focusMode
    ? resolvedIds.size
    : (currentQuestState?.resolved ?? 0);
  const progressTotal = focusMode
    ? allItems.length
    : (currentQuestState?.planned ?? currentItems.length);
  const progressPercent =
    progressTotal > 0 ? Math.round((progressCurrent / progressTotal) * 100) : 0;

  const nextLabel = pendingQuestDone
    ? "Continue"
    : completed
      ? "Finish"
      : "Next";

  return (
    <div
      className={`flex min-h-screen flex-col ${effectiveTheme.shellClass}`}
      style={effectiveTheme.shellStyle}
    >
      {!embed ? (
        <header className="flex items-center justify-between px-4 py-3">
          <p className="text-sm font-semibold opacity-80">{intro.title}</p>
          {mode === "preview" ? (
            <span className="rounded-full border px-3 py-1 text-xs font-medium">
              Preview — responses aren&apos;t saved
            </span>
          ) : focusMode ? null : (
            <span className="text-sm opacity-80">
              {level ? `${level.name} · ` : ""}
              {mechanics.showXp
                ? `${effectiveTheme.xpLabel}: ${xpEarned}`
                : ""}
            </span>
          )}
        </header>
      ) : null}

      {phase === "playing" ? (
        <div className="px-4 pb-2">
          <div
            role="progressbar"
            aria-valuenow={progressCurrent}
            aria-valuemin={0}
            aria-valuemax={progressTotal}
            aria-label="Questions completed"
            className="mx-auto h-2 w-full max-w-xl overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
          >
            <div
              className={`h-full transition-all ${effectiveTheme.accentClass}`}
              style={{
                width: `${progressPercent}%`,
                ...(effectiveTheme.accentStyle ?? {}),
              }}
            />
          </div>
        </div>
      ) : null}

      <main className="flex flex-1 items-start justify-center overflow-y-auto p-4 sm:items-center">
        {phase === "loading" ? (
          <p role="status" className="text-sm opacity-70">
            Loading…
          </p>
        ) : null}

        {phase === "start" ? (
          <StartScreen
            title={intro.title}
            description={intro.description}
            subject={intro.subject}
            audience={intro.audience}
            questionCount={allItems.length || intro.totals.activities}
            theme={theme}
            starting={starting}
            offerFocusMode={mechanics.focusModeEnabled}
            onStart={handleStart}
          />
        ) : null}

        {phase === "map" && playerView ? (
          <QuestMap
            view={playerView}
            questStates={questStates}
            theme={effectiveTheme}
            onEnterQuest={(questId) =>
              enterQuest(questId, allItems, resolvedIds)
            }
          />
        ) : null}

        {phase === "playing" && currentItem ? (
          <QuestionCard
            key={`${currentItem.activityNodeId}:${retryNonce}`}
            question={currentItem.question}
            questTitle={currentItem.questTitle}
            index={currentIndex}
            total={currentItems.length}
            feedback={feedback}
            submitting={submitting}
            nextLabel={nextLabel}
            theme={effectiveTheme}
            onSubmit={handleSubmit}
            onNext={handleNext}
            onRetry={handleRetry}
          />
        ) : null}

        {phase === "questDone" && questDone ? (
          <QuestDoneScreen
            questTitle={questDone.title}
            xpAwarded={mechanics.showXp ? questDone.xpAwarded : 0}
            correct={
              questStates.find((s) => s.questId === questDone.questId)
                ?.correct ?? 0
            }
            planned={
              questStates.find((s) => s.questId === questDone.questId)
                ?.planned ?? 0
            }
            gameCompleted={completed || questList.length === 1}
            theme={effectiveTheme}
            onContinue={handleQuestDoneContinue}
          />
        ) : null}

        {phase === "complete" ? (
          <CompletionScreen
            title={intro.title}
            score={score}
            maxScore={plannedMaxScore || intro.totals.maxScore}
            correctCount={correctCount}
            totalQuestions={allItems.length || intro.totals.activities}
            xpEarned={xpEarned}
            showXp={!focusMode && mechanics.showXp}
            levelName={focusMode ? null : (level?.name ?? null)}
            theme={effectiveTheme}
            onReplay={handleReplay}
          />
        ) : null}
      </main>
    </div>
  );
}
