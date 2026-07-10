"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import type { ThemePreset } from "@/modules/games/themes";
import type { GameDefinition } from "@/modules/publishing/definition";
import type { LearnerAnswer } from "@/modules/runtime/answers";
import { gradeAnswer } from "@/modules/runtime/grading";
import {
  allQuestsSatisfied,
  computeQuestStates,
  fullPlan,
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
  theme: ThemePreset;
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

export function PlayerShell({
  mode,
  slug,
  intro,
  theme,
  embed = false,
  previewDefinition,
  previewView,
}: PlayerShellProps) {
  const storageKey = `qf:session:${slug}`;

  const [phase, setPhase] = useState<Phase>(
    mode === "preview" ? "start" : "loading",
  );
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
  const [answeredIds, setAnsweredIds] = useState<Set<string>>(new Set());
  // Preview grading needs the running response list to recompute quest states.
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
  const [submitting, setSubmitting] = useState(false);
  const [starting, setStarting] = useState(false);

  // One idempotency key per activity attempt: reused across retries of the
  // same submission, regenerated when the learner moves on. Lazily filled —
  // refs must not call impure functions during render.
  const idempotencyKeyRef = useRef<string | null>(null);
  const questionShownAtRef = useRef<number | null>(null);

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

  const currentQuestEntry =
    questList.find((entry) => entry.quest.id === currentQuestId) ?? null;

  const questItems: PlayItem[] = useMemo(
    () =>
      currentQuestEntry
        ? currentQuestEntry.quest.activities.map((activity) => ({
            activityNodeId: activity.id,
            questId: currentQuestEntry.quest.id,
            questTitle: `${currentQuestEntry.chapterTitle} — ${currentQuestEntry.quest.title}`,
            question: activity.question,
          }))
        : [],
    [currentQuestEntry],
  );

  const plannedMaxScore = useMemo(
    () =>
      questList
        .flatMap((entry) => entry.quest.activities)
        .reduce((sum, activity) => sum + activity.question.points, 0),
    [questList],
  );
  const plannedTotal = useMemo(
    () =>
      questList.reduce(
        (sum, entry) => sum + entry.quest.activities.length,
        0,
      ),
    [questList],
  );
  const correctCount = questStates.reduce((sum, s) => sum + s.correct, 0);

  const enterQuest = useCallback(
    (questId: string, view: PlayerGameView, answered: Set<string>) => {
      const entry = view.chapters
        .flatMap((chapter) => chapter.quests)
        .find((quest) => quest.id === questId);
      const firstUnanswered =
        entry?.activities.findIndex(
          (activity) => !answered.has(activity.id),
        ) ?? 0;
      setCurrentQuestId(questId);
      setCurrentIndex(Math.max(0, firstUnanswered));
      setFeedback(null);
      setPendingQuestDone(null);
      idempotencyKeyRef.current = null;
      questionShownAtRef.current = Date.now();
      setPhase("playing");
    },
    [],
  );

  /** Land on the right screen given fresh state (map for multi-quest games). */
  const landAfterLoad = useCallback(
    (
      view: PlayerGameView,
      states: QuestState[],
      isCompleted: boolean,
      answered: Set<string>,
    ) => {
      if (isCompleted) {
        setPhase("complete");
        return;
      }
      const quests = view.chapters.flatMap((chapter) => chapter.quests);
      if (quests.length === 1 && quests[0]) {
        enterQuest(quests[0].id, view, answered);
        return;
      }
      setPhase("map");
    },
    [enterQuest],
  );

  const applySessionPayload = useCallback(
    (payload: {
      sessionId: string;
      playerView: PlayerGameView;
      progress: {
        score: number;
        xpEarned: number;
        completed: boolean;
        questStates: QuestState[];
        answered: { activityNodeId: string; isCorrect: boolean }[];
      };
    }) => {
      const answered = new Set(
        payload.progress.answered.map((a) => a.activityNodeId),
      );
      setSessionId(payload.sessionId);
      setPlayerView(payload.playerView);
      setQuestStates(payload.progress.questStates);
      setScore(payload.progress.score);
      setXpEarned(payload.progress.xpEarned);
      setCompleted(payload.progress.completed);
      setAnsweredIds(answered);
      setFeedback(null);
      setPendingQuestDone(null);
      idempotencyKeyRef.current = null;
      questionShownAtRef.current = Date.now();
      landAfterLoad(
        payload.playerView,
        payload.progress.questStates,
        payload.progress.completed,
        answered,
      );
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
        applySessionPayload(payload);
      } else {
        window.localStorage.removeItem(storageKey);
        setPhase("start");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [mode, storageKey, applySessionPayload]);

  async function handleStart(displayName: string) {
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
      landAfterLoad(playerView, states, false, new Set());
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
      applySessionPayload(payload);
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
    const item = questItems[currentIndex];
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

      setPreviewResponses(nextResponses);
      setQuestStates(statesAfter);
      setScore((previous) => previous + grade.pointsAwarded);
      if (becameSatisfied) {
        setXpEarned((previous) => previous + questNode.xpReward);
        setPendingQuestDone({
          questId: item.questId,
          title: questNode.title,
          xpAwarded: questNode.xpReward,
        });
      }
      setCompleted(allQuestsSatisfied(statesAfter));
      setAnsweredIds((previous) => new Set(previous).add(item.activityNodeId));
      setFeedback({
        isCorrect: grade.isCorrect,
        correctness: grade.correctness,
        pointsAwarded: grade.pointsAwarded,
        explanation: node.question.explanation,
        reveal: grade.reveal,
      });
      return;
    }

    if (!sessionId) {
      return;
    }
    setSubmitting(true);
    // Reused verbatim if this submission is retried after a network failure.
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
          // Local state fell out of sync (e.g. another tab) — re-sync.
          const stateResponse = await fetch(`/api/play/sessions/${sessionId}`);
          if (stateResponse.ok) {
            applySessionPayload(await stateResponse.json());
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
      setAnsweredIds((previous) => new Set(previous).add(item.activityNodeId));
      setPendingQuestDone(result.questJustSatisfied);
      setFeedback({
        isCorrect: result.isCorrect,
        correctness: result.correctness,
        pointsAwarded: result.pointsAwarded,
        explanation: result.explanation,
        reveal: result.reveal,
      });
    } catch {
      // Keep the same idempotency key — retrying is safe.
      toast.error("Connection problem — your answer wasn't saved. Try again.");
    } finally {
      setSubmitting(false);
    }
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

    const nextIndex = questItems.findIndex(
      (item, index) =>
        index > currentIndex && !answeredIds.has(item.activityNodeId),
    );
    if (nextIndex >= 0) {
      setCurrentIndex(nextIndex);
      return;
    }
    // Defensive: no unanswered questions but the quest is not satisfied —
    // fall back to the map rather than a dead end.
    setPhase(questList.length === 1 ? "complete" : "map");
  }

  function handleQuestDoneContinue() {
    setQuestDone(null);
    if (completed) {
      setPhase("complete");
      return;
    }
    if (questList.length === 1) {
      setPhase("complete");
      return;
    }
    setPhase("map");
  }

  function handleReplay() {
    if (mode === "live") {
      window.localStorage.removeItem(storageKey);
      setSessionId(null);
    }
    setAnsweredIds(new Set());
    setPreviewResponses([]);
    setQuestStates([]);
    setScore(0);
    setXpEarned(0);
    setCompleted(false);
    setCurrentQuestId(null);
    setCurrentIndex(0);
    setFeedback(null);
    setPendingQuestDone(null);
    setQuestDone(null);
    setPhase("start");
  }

  const currentItem = questItems[currentIndex];
  const currentQuestState =
    questStates.find((state) => state.questId === currentQuestId) ?? null;
  const questProgressPercent =
    currentQuestState && currentQuestState.planned > 0
      ? Math.round(
          (currentQuestState.answered / currentQuestState.planned) * 100,
        )
      : 0;

  const nextLabel = pendingQuestDone ? "Continue" : "Next";

  return (
    <div className={`flex min-h-screen flex-col ${theme.shellClass}`}>
      {!embed ? (
        <header className="flex items-center justify-between px-4 py-3">
          <p className="text-sm font-semibold opacity-80">{intro.title}</p>
          {mode === "preview" ? (
            <span className="rounded-full border px-3 py-1 text-xs font-medium">
              Preview — responses aren&apos;t saved
            </span>
          ) : (
            <span className="text-sm opacity-80">
              {theme.xpLabel}: {xpEarned}
            </span>
          )}
        </header>
      ) : null}

      {phase === "playing" && currentQuestState ? (
        <div className="px-4 pb-2">
          <div
            role="progressbar"
            aria-valuenow={currentQuestState.answered}
            aria-valuemin={0}
            aria-valuemax={currentQuestState.planned}
            aria-label={`Questions answered in ${currentQuestState.title}`}
            className="mx-auto h-2 w-full max-w-xl overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
          >
            <div
              className={`h-full transition-all ${theme.accentClass}`}
              style={{ width: `${questProgressPercent}%` }}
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
            questionCount={plannedTotal || intro.totals.activities}
            theme={theme}
            starting={starting}
            onStart={handleStart}
          />
        ) : null}

        {phase === "map" && playerView ? (
          <QuestMap
            view={playerView}
            questStates={questStates}
            theme={theme}
            onEnterQuest={(questId) =>
              enterQuest(questId, playerView, answeredIds)
            }
          />
        ) : null}

        {phase === "playing" && currentItem ? (
          <QuestionCard
            key={currentItem.activityNodeId}
            question={currentItem.question}
            questTitle={currentItem.questTitle}
            index={currentIndex}
            total={questItems.length}
            feedback={feedback}
            submitting={submitting}
            nextLabel={nextLabel}
            theme={theme}
            onSubmit={handleSubmit}
            onNext={handleNext}
          />
        ) : null}

        {phase === "questDone" && questDone ? (
          <QuestDoneScreen
            questTitle={questDone.title}
            xpAwarded={questDone.xpAwarded}
            correct={
              questStates.find((s) => s.questId === questDone.questId)
                ?.correct ?? 0
            }
            planned={
              questStates.find((s) => s.questId === questDone.questId)
                ?.planned ?? 0
            }
            gameCompleted={completed || questList.length === 1}
            theme={theme}
            onContinue={handleQuestDoneContinue}
          />
        ) : null}

        {phase === "complete" ? (
          <CompletionScreen
            title={intro.title}
            score={score}
            maxScore={plannedMaxScore || intro.totals.maxScore}
            correctCount={correctCount}
            totalQuestions={plannedTotal || intro.totals.activities}
            xpEarned={xpEarned}
            theme={theme}
            onReplay={handleReplay}
          />
        ) : null}
      </main>
    </div>
  );
}
