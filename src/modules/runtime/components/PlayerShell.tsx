"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import type { ThemePreset } from "@/modules/games/themes";
import type { GameDefinition } from "@/modules/publishing/definition";
import type { LearnerAnswer } from "@/modules/runtime/answers";
import { gradeAnswer } from "@/modules/runtime/grading";
import type {
  PlayerGameView,
  PlayerQuestion,
} from "@/modules/runtime/player-view";
import { toPlayerView } from "@/modules/runtime/player-view";
import { CompletionScreen } from "@/modules/runtime/components/CompletionScreen";
import {
  QuestionCard,
  type FeedbackView,
} from "@/modules/runtime/components/QuestionCard";
import { StartScreen } from "@/modules/runtime/components/StartScreen";

interface PlayItem {
  activityNodeId: string;
  questTitle: string;
  question: PlayerQuestion;
}

interface ProgressState {
  score: number;
  xpEarned: number;
  answeredCount: number;
  totalActivities: number;
  completed: boolean;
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

type Phase = "loading" | "start" | "playing" | "complete";

function flattenView(view: PlayerGameView): PlayItem[] {
  return view.chapters.flatMap((chapter) =>
    chapter.quests.flatMap((quest) =>
      quest.activities.map((activity) => ({
        activityNodeId: activity.id,
        questTitle: `${chapter.title} — ${quest.title}`,
        question: activity.question,
      })),
    ),
  );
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
  const [progress, setProgress] = useState<ProgressState>({
    score: 0,
    xpEarned: 0,
    answeredCount: 0,
    totalActivities: intro.totals.activities,
    completed: false,
  });
  const [answeredIds, setAnsweredIds] = useState<Set<string>>(new Set());
  const [correctCount, setCorrectCount] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackView | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [starting, setStarting] = useState(false);

  // One idempotency key per activity attempt: reused across retries of the
  // same submission, regenerated when the learner moves on. Lazily filled —
  // refs must not call impure functions during render.
  const idempotencyKeyRef = useRef<string | null>(null);
  const questionShownAtRef = useRef<number | null>(null);

  const items = useMemo(
    () => (playerView ? flattenView(playerView) : []),
    [playerView],
  );

  const applySessionPayload = useCallback(
    (payload: {
      sessionId: string;
      playerView: PlayerGameView;
      progress: ProgressState & {
        answered: { activityNodeId: string; isCorrect: boolean }[];
      };
    }) => {
      setSessionId(payload.sessionId);
      setPlayerView(payload.playerView);
      setProgress(payload.progress);
      setAnsweredIds(
        new Set(payload.progress.answered.map((a) => a.activityNodeId)),
      );
      setCorrectCount(
        payload.progress.answered.filter((a) => a.isCorrect).length,
      );
      const flat = flattenView(payload.playerView);
      const answeredSet = new Set(
        payload.progress.answered.map((a) => a.activityNodeId),
      );
      const firstUnanswered = flat.findIndex(
        (item) => !answeredSet.has(item.activityNodeId),
      );
      setCurrentIndex(firstUnanswered === -1 ? 0 : firstUnanswered);
      setFeedback(null);
      idempotencyKeyRef.current = null;
      questionShownAtRef.current = Date.now();
      setPhase(payload.progress.completed ? "complete" : "playing");
    },
    [],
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
      setPhase("playing");
      questionShownAtRef.current = Date.now();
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

  function recordAnswer(item: PlayItem, view: FeedbackView) {
    setAnsweredIds((previous) => new Set(previous).add(item.activityNodeId));
    if (view.isCorrect) {
      setCorrectCount((count) => count + 1);
    }
    setFeedback(view);
  }

  async function handleSubmit(answer: LearnerAnswer) {
    const item = items[currentIndex];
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
      if (!node) {
        return;
      }
      const grade = gradeAnswer(node.question.content, answer, node.question.points);
      if (!grade.valid) {
        toast.error(grade.reason);
        return;
      }
      const answeredCount = progress.answeredCount + 1;
      setProgress((previous) => ({
        ...previous,
        score: previous.score + grade.pointsAwarded,
        answeredCount,
        completed: answeredCount >= previous.totalActivities,
      }));
      recordAnswer(item, {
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
      setProgress(result.progress);
      recordAnswer(item, {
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

    const nextIndex = items.findIndex(
      (item, index) =>
        index > currentIndex && !answeredIds.has(item.activityNodeId),
    );
    const anyUnanswered = items.findIndex(
      (item) => !answeredIds.has(item.activityNodeId),
    );

    if (progress.completed || (nextIndex === -1 && anyUnanswered === -1)) {
      setPhase("complete");
      if (mode === "live") {
        window.localStorage.removeItem(storageKey);
      }
      return;
    }
    setCurrentIndex(nextIndex === -1 ? anyUnanswered : nextIndex);
  }

  function handleReplay() {
    if (mode === "live") {
      window.localStorage.removeItem(storageKey);
      setSessionId(null);
    }
    setAnsweredIds(new Set());
    setCorrectCount(0);
    setCurrentIndex(0);
    setFeedback(null);
    setProgress({
      score: 0,
      xpEarned: 0,
      answeredCount: 0,
      totalActivities: intro.totals.activities,
      completed: false,
    });
    setPhase("start");
  }

  const currentItem = items[currentIndex];
  const progressPercent =
    progress.totalActivities > 0
      ? Math.round((progress.answeredCount / progress.totalActivities) * 100)
      : 0;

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
              {theme.xpLabel}: {progress.xpEarned}
            </span>
          )}
        </header>
      ) : null}

      {phase === "playing" ? (
        <div className="px-4 pb-2">
          <div
            role="progressbar"
            aria-valuenow={progress.answeredCount}
            aria-valuemin={0}
            aria-valuemax={progress.totalActivities}
            aria-label="Questions answered"
            className="mx-auto h-2 w-full max-w-xl overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
          >
            <div
              className={`h-full transition-all ${theme.accentClass}`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      ) : null}

      <main className="flex flex-1 items-center justify-center p-4">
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
            questionCount={intro.totals.activities}
            theme={theme}
            starting={starting}
            onStart={handleStart}
          />
        ) : null}

        {phase === "playing" && currentItem ? (
          <QuestionCard
            key={currentItem.activityNodeId}
            question={currentItem.question}
            questTitle={currentItem.questTitle}
            index={currentIndex}
            total={items.length}
            feedback={feedback}
            submitting={submitting}
            isLast={progress.answeredCount >= progress.totalActivities}
            theme={theme}
            onSubmit={handleSubmit}
            onNext={handleNext}
          />
        ) : null}

        {phase === "complete" ? (
          <CompletionScreen
            title={intro.title}
            score={progress.score}
            maxScore={intro.totals.maxScore}
            correctCount={correctCount}
            totalQuestions={progress.totalActivities}
            xpEarned={progress.xpEarned}
            theme={theme}
            onReplay={handleReplay}
          />
        ) : null}
      </main>
    </div>
  );
}
