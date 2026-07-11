"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import type { Mechanics } from "@/modules/games/customization";
import { levelForXp } from "@/modules/games/customization";
import type { RuntimeTheme } from "@/modules/games/themes";
import type { GameDefinition } from "@/modules/publishing/definition";
import type { LearnerAnswer } from "@/modules/runtime/answers";
import {
  computeBattleProgress,
  defaultEnemyFor,
  enemyHpFor,
  extraAttemptsByNode,
  fiftyFiftyEligible,
  isCritRow,
  pickFiftyFiftyEliminations,
  POWER_COST,
  type BattleProgress,
  type PowerKind,
  type PowerSpendRow,
} from "@/modules/runtime/battle";
import { bossIntroFor } from "@/modules/runtime/cinematics";
import {
  BossIntro,
  TitleLoopBackdrop,
} from "@/modules/runtime/components/battle/BossIntro";
import { useSfx } from "@/modules/runtime/components/battle/useSfx";
import { BESTIARY, type BestiaryKey } from "@/modules/runtime/bestiary";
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
  PlayerQuest,
  PlayerQuestion,
} from "@/modules/runtime/player-view";
import { toPlayerView } from "@/modules/runtime/player-view";
import {
  BattleScene,
  FEEDBACK_DELAY_MS,
  type BattleEnemyView,
  type BattleEvent,
} from "@/modules/runtime/components/battle/BattleScene";
import { use3dCapable } from "@/modules/runtime/components/battle/use3dCapable";
import dynamic from "next/dynamic";

// The walkable 3D overworld ships in its own chunk; the 2D map is the fallback.
const WalkableOverworld = dynamic(
  () => import("@/modules/runtime/components/battle/WalkableOverworld"),
  { ssr: false },
);
import { CompletionScreen } from "@/modules/runtime/components/CompletionScreen";
import { QuestDoneScreen } from "@/modules/runtime/components/QuestDoneScreen";
import { QuestMap } from "@/modules/runtime/components/QuestMap";
import {
  QuestionCard,
  type FeedbackView,
} from "@/modules/runtime/components/QuestionCard";
import { StartScreen } from "@/modules/runtime/components/StartScreen";
import { VideoLesson } from "@/modules/runtime/components/VideoLesson";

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

type Phase =
  | "loading"
  | "start"
  | "map"
  | "video"
  | "playing"
  | "questDone"
  | "complete";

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
    {
      activityNodeId: string;
      isCorrect: boolean;
      attemptNumber: number;
      responseTimeMs: number;
    }[]
  >([]);
  // Battle mode (presentation over the encounter engine).
  const [battleProgress, setBattleProgress] = useState<BattleProgress | null>(
    null,
  );
  const [spentPowers, setSpentPowers] = useState<
    { activityNodeId: string; kind: PowerKind; payload: unknown }[]
  >([]);
  const [enemyEvent, setEnemyEvent] = useState<{
    kind: BattleEvent;
    nonce: number;
  }>({ kind: null, nonce: 0 });
  const [lastCrit, setLastCrit] = useState(false);
  const [spendingPower, setSpendingPower] = useState(false);
  // Energy-attack flow: a correct answer in battle CHARGES a strike. The
  // whole result (display updates + feedback) is held until the learner
  // presses ATTACK (or auto-unleash fires) — pacing only, the server has
  // already committed everything.
  const [chargedStrike, setChargedStrike] = useState<{
    crit: boolean;
    apply: () => void;
    feedback: FeedbackView;
  } | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unleashGuardRef = useRef(false);
  // Boss-intro cinematic: once per session per quest (survives refresh).
  const [bossIntro, setBossIntro] = useState<{
    questId: string;
    src: string;
    enemyName: string;
  } | null>(null);
  const introsKey = `${storageKey}:intros`;
  const [currentQuestId, setCurrentQuestId] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  // Set to the bound activity id while a video lesson is paused at a checkpoint.
  const [videoCheckpoint, setVideoCheckpoint] = useState<string | null>(null);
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
  // Battle is presentation only, and focus mode strips it entirely.
  const battleOn = mechanics.battle.enabled && !focusMode;
  const capable3d = use3dCapable();
  const sfx = useSfx();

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
  // enterQuest() has stable ([]) deps but needs the latest quests to decide
  // whether a quest opens with a video lesson — read it from this ref.
  const questListRef = useRef(questList);
  useEffect(() => {
    questListRef.current = questList;
  }, [questList]);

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

  // Entering a fresh boss quest (no answers yet) plays its intro cinematic
  // when a video exists for the creature. Deferred setState (timer) keeps
  // the effect compiler-clean; the seen-list makes it once per session.
  useEffect(() => {
    if (phase !== "playing" || !battleOn || !currentQuestId || !playerView) {
      return;
    }
    const timer = setTimeout(() => {
      const quest = playerView.chapters
        .flatMap((chapter) => chapter.quests)
        .find((candidate) => candidate.id === currentQuestId);
      const enemy = quest?.enemy;
      const src = enemy?.boss ? bossIntroFor(enemy.bestiaryKey) : null;
      if (!src) {
        return;
      }
      const state = questStates.find((s) => s.questId === currentQuestId);
      if ((state?.answered ?? 0) > 0) {
        return;
      }
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return;
      }
      try {
        const seen: unknown = JSON.parse(
          window.localStorage.getItem(introsKey) ?? "[]",
        );
        if (Array.isArray(seen) && seen.includes(currentQuestId)) {
          return;
        }
      } catch {
        // Unreadable seen-list — treat as unseen.
      }
      setBossIntro({
        questId: currentQuestId,
        src,
        enemyName:
          enemy?.name ?? defaultEnemyFor(currentQuestId).name,
      });
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fires on quest entry; seen-list guards replays
  }, [phase, currentQuestId, battleOn, playerView]);

  function dismissBossIntro() {
    if (!bossIntro) {
      return;
    }
    try {
      const seen: unknown = JSON.parse(
        window.localStorage.getItem(introsKey) ?? "[]",
      );
      const list = Array.isArray(seen) ? seen : [];
      window.localStorage.setItem(
        introsKey,
        JSON.stringify([...list, bossIntro.questId]),
      );
    } catch {
      // Storage unavailable — the intro may replay next session; harmless.
    }
    setBossIntro(null);
    // Crit timing starts when the learner can actually read the question.
    questionShownAtRef.current = Date.now();
  }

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
      setVideoCheckpoint(null);
      idempotencyKeyRef.current = null;
      questionShownAtRef.current = Date.now();
      // A fresh quest with a video lesson opens on the video; resuming a
      // partly-answered quest goes straight to its remaining questions.
      const quest = questListRef.current.find(
        (entry) => entry.quest.id === questId,
      )?.quest;
      const nothingResolved = questItems.every(
        (item) => !resolved.has(item.activityNodeId),
      );
      setPhase(quest?.video?.videoUrl && nothingResolved ? "video" : "playing");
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
        const single = focus ? null : (quests[0] ?? null);
        setCurrentQuestId(single?.id ?? null);
        setCurrentIndex(Math.max(0, first));
        setVideoCheckpoint(null);
        idempotencyKeyRef.current = null;
        questionShownAtRef.current = Date.now();
        // A fresh single-quest game with a video opens on it (never in focus
        // mode, which strips extras); a resumed one skips straight to play.
        const openOnVideo =
          !focus && Boolean(single?.video?.videoUrl) && resolved.size === 0;
        setPhase(openOnVideo ? "video" : "playing");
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
          battle:
            | (BattleProgress & {
                powers: {
                  activityNodeId: string;
                  kind: PowerKind;
                  payload: unknown;
                }[];
              })
            | null;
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
      setBattleProgress(payload.progress.battle);
      setSpentPowers(payload.progress.battle?.powers ?? []);
      setEnemyEvent({ kind: null, nonce: 0 });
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
        window.localStorage.removeItem(`${storageKey}:intros`);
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
      setBattleProgress(
        mechanics.battle.enabled && !focus
          ? computeBattleProgress([], [])
          : null,
      );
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

  /**
   * Route a graded result to the screen. Correct answers in battle are HELD
   * as a charged strike — nothing visible (HP, score, feedback) updates
   * until the ATTACK press applies it all at once. Wrong answers and
   * non-battle games deliver immediately, exactly as before.
   */
  function deliverResult(delivered: {
    isCorrect: boolean;
    crit: boolean;
    apply: () => void;
    feedback: FeedbackView;
  }) {
    // Video checkpoints show a plain question (no battle stage), so there is no
    // ATTACK button to unleash — apply the result immediately instead.
    if (battleOn && delivered.isCorrect && videoCheckpoint === null) {
      unleashGuardRef.current = false;
      sfx.play("charge");
      setChargedStrike(delivered);
      return;
    }
    if (battleOn && !delivered.isCorrect) {
      sfx.play("counter");
    }
    delivered.apply();
    setFeedback(delivered.feedback);
  }

  function unleashAttack() {
    const held = chargedStrike;
    // The click handler and the auto-unleash timer can race within one
    // render — the ref guard makes exactly one of them win.
    if (!held || unleashGuardRef.current) {
      return;
    }
    unleashGuardRef.current = true;
    setChargedStrike(null);
    sfx.play("attack");
    held.apply();
    // Impact lands ~320ms into the choreography; the banner follows it.
    setTimeout(() => sfx.play(held.crit ? "crit" : "impact"), 320);
    feedbackTimerRef.current = setTimeout(() => {
      feedbackTimerRef.current = null;
      setFeedback(held.feedback);
    }, FEEDBACK_DELAY_MS);
  }

  function clearHeldStrike() {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setChargedStrike(null);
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
      const priorAttempts =
        rollupAttempts(previewResponses).get(item.activityNodeId)?.attempts ?? 0;
      const attempts = priorAttempts + 1;
      const previewShownAt = questionShownAtRef.current ?? Date.now();
      const newRow = {
        activityNodeId: item.activityNodeId,
        isCorrect: grade.isCorrect,
        attemptNumber: attempts,
        responseTimeMs: Math.max(1, Date.now() - previewShownAt),
      };
      const nextResponses = [...previewResponses, newRow];
      const previewSpendRows: PowerSpendRow[] = spentPowers.map((spend) => ({
        activityNodeId: spend.activityNodeId,
        kind: spend.kind,
      }));
      const previewExtra = extraAttemptsByNode(previewSpendRows);
      const statesBefore = computeQuestStates(
        previewDefinition,
        plan,
        previewResponses,
        previewExtra,
      );
      const statesAfter = computeQuestStates(
        previewDefinition,
        plan,
        nextResponses,
        previewExtra,
      );
      const wasSatisfied = statesBefore.find(
        (s) => s.questId === item.questId,
      )?.satisfied;
      const isSatisfied = statesAfter.find(
        (s) => s.questId === item.questId,
      )?.satisfied;
      const becameSatisfied = !wasSatisfied && Boolean(isSatisfied);

      const maxAttempts =
        questNode.encounter.maxAttempts +
        (previewExtra.get(item.activityNodeId) ?? 0);
      const canRetry =
        !grade.isCorrect && attempts < maxAttempts && !isSatisfied;
      const firstAttempt = attempts === 1;
      const awarded = firstAttempt ? grade.pointsAwarded : 0;

      // Record the attempt immediately (grading is done); everything the
      // learner SEES goes through deliverResult so battle can hold it.
      setPreviewResponses(nextResponses);
      deliverResult({
        isCorrect: grade.isCorrect,
        crit: isCritRow(newRow),
        apply: () => {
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
          if (battleOn) {
            setBattleProgress(
              computeBattleProgress(nextResponses, previewSpendRows),
            );
            setLastCrit(isCritRow(newRow));
            setEnemyEvent((previous) => ({
              kind: grade.isCorrect ? "hit" : canRetry ? "strike" : "wear",
              nonce: previous.nonce + 1,
            }));
          }
        },
        feedback: {
          isCorrect: grade.isCorrect,
          correctness: grade.correctness,
          pointsAwarded: awarded,
          explanation: canRetry ? null : node.question.explanation,
          reveal: canRetry ? null : grade.reveal,
          canRetry,
          attemptsRemaining: Math.max(0, maxAttempts - attempts),
        },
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
          window.localStorage.removeItem(`${storageKey}:intros`);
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
      deliverResult({
        isCorrect: Boolean(result.isCorrect),
        crit: Boolean(result.crit),
        apply: () => {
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
          if (battleOn && result.battle) {
            setBattleProgress(result.battle);
            setLastCrit(Boolean(result.crit));
            setEnemyEvent((previous) => ({
              kind: result.isCorrect
                ? "hit"
                : result.canRetry
                  ? "strike"
                  : "wear",
              nonce: previous.nonce + 1,
            }));
          }
        },
        feedback: {
          isCorrect: result.isCorrect,
          correctness: result.correctness,
          pointsAwarded: result.pointsAwarded,
          explanation: result.explanation,
          reveal: result.reveal,
          canRetry: result.canRetry,
          attemptsRemaining: result.attemptsRemaining,
        },
      });
    } catch {
      toast.error("Connection problem — your answer wasn't saved. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleRetry() {
    clearHeldStrike();
    setFeedback(null);
    idempotencyKeyRef.current = null;
    questionShownAtRef.current = Date.now();
    setEnemyEvent((previous) => ({ kind: null, nonce: previous.nonce }));
    setLastCrit(false);
    setRetryNonce((nonce) => nonce + 1);
  }

  /** Move to the next unresolved question in this quest (wraps around). */
  function advanceWithinQuest(): boolean {
    const nextIndex = currentItems.findIndex(
      (item, index) =>
        index > currentIndex && !resolvedIds.has(item.activityNodeId),
    );
    if (nextIndex >= 0) {
      setCurrentIndex(nextIndex);
      return true;
    }
    const anyUnresolved = currentItems.findIndex(
      (item, index) =>
        index !== currentIndex && !resolvedIds.has(item.activityNodeId),
    );
    if (anyUnresolved >= 0) {
      setCurrentIndex(anyUnresolved);
      return true;
    }
    return false;
  }

  function handleNext() {
    clearHeldStrike();
    setFeedback(null);
    idempotencyKeyRef.current = null;
    questionShownAtRef.current = Date.now();
    setEnemyEvent((previous) => ({ kind: null, nonce: previous.nonce }));
    setLastCrit(false);

    if (pendingQuestDone) {
      if (battleOn) {
        sfx.play("victory");
      }
      setQuestDone(pendingQuestDone);
      setPendingQuestDone(null);
      setPhase("questDone");
      if (mode === "live" && completed) {
        window.localStorage.removeItem(storageKey);
        window.localStorage.removeItem(`${storageKey}:intros`);
      }
      return;
    }

    if (completed) {
      setPhase("complete");
      if (mode === "live") {
        window.localStorage.removeItem(storageKey);
        window.localStorage.removeItem(`${storageKey}:intros`);
      }
      return;
    }

    if (advanceWithinQuest()) {
      return;
    }
    // Quest exhausted but game continues.
    setPhase(focusMode || questList.length === 1 ? "complete" : "map");
  }

  async function handleSpendPower(kind: PowerKind) {
    const item = currentItems[currentIndex];
    if (!item || spendingPower || submitting || feedback) {
      return;
    }

    if (mode === "preview") {
      if (!previewDefinition || !battleProgress) {
        return;
      }
      if (battleProgress.tokensAvailable < POWER_COST) {
        return;
      }
      let payload: unknown = null;
      if (kind === "FIFTY_FIFTY") {
        const node = previewDefinition.chapters
          .flatMap((chapter) => chapter.quests)
          .flatMap((quest) => quest.activities)
          .find((activity) => activity.id === item.activityNodeId);
        if (!node || node.question.content.kind !== "MCQ_SINGLE") {
          return;
        }
        payload = {
          eliminatedOptionIds: pickFiftyFiftyEliminations(
            node.question.content,
            `preview:5050:${item.activityNodeId}`,
          ),
        };
      }
      const nextSpends = [
        ...spentPowers,
        { activityNodeId: item.activityNodeId, kind, payload },
      ];
      setSpentPowers(nextSpends);
      setBattleProgress(
        computeBattleProgress(
          previewResponses,
          nextSpends.map((s) => ({
            activityNodeId: s.activityNodeId,
            kind: s.kind,
          })),
        ),
      );
      if (kind === "SKIP") {
        idempotencyKeyRef.current = null;
        questionShownAtRef.current = Date.now();
        advanceWithinQuest();
      }
      return;
    }

    if (!sessionId) {
      return;
    }
    setSpendingPower(true);
    try {
      const response = await fetch(`/api/play/sessions/${sessionId}/powers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: crypto.randomUUID(),
          kind,
          activityNodeId: item.activityNodeId,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        const code = body?.error?.code as string | undefined;
        if (code === "SESSION_COMPLETED") {
          const stateResponse = await fetch(`/api/play/sessions/${sessionId}`);
          if (stateResponse.ok) {
            applySessionPayload(await stateResponse.json(), focusMode);
          }
        } else {
          toast.error(body?.error?.message ?? "That power isn't available.");
        }
        return;
      }
      const result = await response.json();
      setBattleProgress(result.battle);
      setSpentPowers((previous) => [
        ...previous,
        {
          activityNodeId: item.activityNodeId,
          kind,
          payload:
            result.effect.kind === "FIFTY_FIFTY"
              ? { eliminatedOptionIds: result.effect.eliminatedOptionIds }
              : null,
        },
      ]);
      if (kind === "SKIP") {
        idempotencyKeyRef.current = null;
        questionShownAtRef.current = Date.now();
        advanceWithinQuest();
      }
    } catch {
      toast.error("Connection problem — the power wasn't used.");
    } finally {
      setSpendingPower(false);
    }
  }

  function handleQuestDoneContinue() {
    setQuestDone(null);
    if (completed || questList.length === 1) {
      setPhase("complete");
      return;
    }
    setPhase("map");
  }

  // ----- video lesson checkpoints -----

  /** The video paused at a checkpoint — surface its bound question. */
  function handleReachCheckpoint(activityNodeId: string) {
    const idx = currentItems.findIndex(
      (item) => item.activityNodeId === activityNodeId,
    );
    if (idx < 0) {
      return; // Bound question isn't in this session's plan — keep playing.
    }
    setCurrentIndex(idx);
    setFeedback(null);
    idempotencyKeyRef.current = null;
    questionShownAtRef.current = Date.now();
    setVideoCheckpoint(activityNodeId);
  }

  /** Learner cleared the checkpoint question — resume (or finish early). */
  function handleCheckpointContinue() {
    setFeedback(null);
    idempotencyKeyRef.current = null;
    questionShownAtRef.current = Date.now();
    setEnemyEvent((previous) => ({ kind: null, nonce: previous.nonce }));
    setLastCrit(false);
    // A checkpoint that cleared the quest early ends the lesson right here.
    if (pendingQuestDone) {
      setQuestDone(pendingQuestDone);
      setPendingQuestDone(null);
      setVideoCheckpoint(null);
      setPhase("questDone");
      if (mode === "live" && completed) {
        window.localStorage.removeItem(storageKey);
        window.localStorage.removeItem(introsKey);
      }
      return;
    }
    setVideoCheckpoint(null); // paused → false resumes playback
  }

  /** Video ended or was skipped — proceed to any remaining questions. */
  function handleVideoComplete() {
    setVideoCheckpoint(null);
    setFeedback(null);
    idempotencyKeyRef.current = null;
    questionShownAtRef.current = Date.now();
    const idx = currentItems.findIndex(
      (item) => !resolvedIds.has(item.activityNodeId),
    );
    if (idx < 0) {
      // Everything was answered at checkpoints.
      if (pendingQuestDone) {
        setQuestDone(pendingQuestDone);
        setPendingQuestDone(null);
        setPhase("questDone");
        return;
      }
      setPhase(focusMode || questList.length === 1 ? "complete" : "map");
      return;
    }
    setCurrentIndex(idx);
    setPhase("playing");
  }

  function handleReplay() {
    if (mode === "live") {
      window.localStorage.removeItem(storageKey);
      window.localStorage.removeItem(`${storageKey}:intros`);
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
    setVideoCheckpoint(null);
    setFeedback(null);
    setPendingQuestDone(null);
    setQuestDone(null);
    setBattleProgress(null);
    setSpentPowers([]);
    setEnemyEvent({ kind: null, nonce: 0 });
    setPhase("start");
  }

  const currentItem = currentItems[currentIndex];
  const currentQuestState =
    questStates.find((state) => state.questId === currentItem?.questId) ?? null;

  // ----- battle derivations for the current question -----
  const resolveEnemyView = useCallback(
    (quest: PlayerQuest): BattleEnemyView => {
      const configured = quest.enemy;
      const fallback = defaultEnemyFor(quest.id);
      const bestiaryKey = configured?.imageUrl
        ? null
        : ((configured?.bestiaryKey as BestiaryKey | null) ??
          fallback.bestiaryKey);
      return {
        name:
          configured?.name ??
          (bestiaryKey ? BESTIARY[bestiaryKey].defaultName : fallback.name),
        bestiaryKey,
        imageUrl: configured?.imageUrl ?? null,
        imageAlt: configured?.imageAlt ?? null,
        taunt: configured?.taunt ?? null,
      };
    },
    [],
  );
  const currentQuest: PlayerQuest | null = currentItem
    ? (questList.find((entry) => entry.quest.id === currentItem.questId)
        ?.quest ?? null)
    : null;
  const battleEnemy: BattleEnemyView | null =
    battleOn && currentQuest ? resolveEnemyView(currentQuest) : null;

  // ----- video lesson derivations -----
  const videoQuest: PlayerQuest | null = currentQuestId
    ? (questList.find((entry) => entry.quest.id === currentQuestId)?.quest ??
      null)
    : null;
  const videoConfig = videoQuest?.video ?? null;
  const videoCheckpoints = videoConfig
    ? videoConfig.checkpoints
        .filter((cp) =>
          currentItems.some((item) => item.activityNodeId === cp.activityId),
        )
        .map((cp) => ({
          activityNodeId: cp.activityId,
          timeSeconds: cp.timeSeconds,
        }))
        .sort((a, b) => a.timeSeconds - b.timeSeconds)
    : [];
  const questDoneQuest: PlayerQuest | null = questDone
    ? (questList.find((entry) => entry.quest.id === questDone.questId)?.quest ??
      null)
    : null;
  const questDoneEnemy: BattleEnemyView | null =
    battleOn && questDoneQuest ? resolveEnemyView(questDoneQuest) : null;
  const currentNodePowers = currentItem
    ? spentPowers.filter(
        (spend) => spend.activityNodeId === currentItem.activityNodeId,
      )
    : [];
  const eliminatedOptionIds = currentNodePowers
    .filter((spend) => spend.kind === "FIFTY_FIFTY")
    .flatMap(
      (spend) =>
        (spend.payload as { eliminatedOptionIds?: string[] } | null)
          ?.eliminatedOptionIds ?? [],
    );
  const powerUsed = (kind: PowerKind) =>
    currentNodePowers.some((spend) => spend.kind === kind);
  const unresolvedInQuest = currentItems.filter(
    (item) => !resolvedIds.has(item.activityNodeId),
  ).length;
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
      {bossIntro ? (
        <BossIntro
          src={bossIntro.src}
          enemyName={bossIntro.enemyName}
          onDone={dismissBossIntro}
        />
      ) : null}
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
          <>
            {battleOn ? <TitleLoopBackdrop /> : null}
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
          </>
        ) : null}

        {phase === "map" && playerView ? (
          battleOn && capable3d && !playerView.game.map ? (
            <WalkableOverworld
              view={playerView}
              questStates={questStates}
              theme={effectiveTheme}
              onEnterQuest={(questId) =>
                enterQuest(questId, allItems, resolvedIds)
              }
            />
          ) : (
            <QuestMap
              view={playerView}
              questStates={questStates}
              theme={effectiveTheme}
              onEnterQuest={(questId) =>
                enterQuest(questId, allItems, resolvedIds)
              }
            />
          )
        ) : null}

        {phase === "video" ? (
          <div className="w-full space-y-4">
            {videoConfig?.videoUrl ? (
              <VideoLesson
                title={videoQuest?.title ?? intro.title}
                videoUrl={videoConfig.videoUrl}
                captionsUrl={videoConfig.captionsUrl}
                transcript={videoConfig.transcript}
                checkpoints={videoCheckpoints}
                paused={videoCheckpoint !== null}
                isResolved={(id) => resolvedIds.has(id)}
                onReachCheckpoint={handleReachCheckpoint}
                onComplete={handleVideoComplete}
                theme={effectiveTheme}
              />
            ) : (
              <div className="mx-auto max-w-2xl text-center">
                <button
                  type="button"
                  onClick={handleVideoComplete}
                  className={`rounded-md px-4 py-2 text-sm font-medium ${effectiveTheme.accentClass}`}
                  style={effectiveTheme.accentStyle}
                >
                  Continue to questions
                </button>
              </div>
            )}
            {videoCheckpoint && currentItem ? (
              <QuestionCard
                key={`${currentItem.activityNodeId}:${retryNonce}`}
                question={currentItem.question}
                questTitle={currentItem.questTitle}
                index={currentIndex}
                total={currentItems.length}
                feedback={feedback}
                submitting={submitting}
                nextLabel="Continue"
                theme={effectiveTheme}
                onSubmit={handleSubmit}
                onNext={handleCheckpointContinue}
                onRetry={handleRetry}
              />
            ) : null}
          </div>
        ) : null}

        {phase === "playing" && currentItem ? (
          battleOn && battleEnemy && currentQuestState ? (
            <BattleScene
              enemy={battleEnemy}
              hp={enemyHpFor(currentQuestState).hp}
              maxHp={enemyHpFor(currentQuestState).maxHp}
              battle={battleProgress}
              event={enemyEvent.kind}
              eventNonce={enemyEvent.nonce}
              showTaunt={currentQuestState.answered === 0}
              fiftyFifty={{
                eligible: fiftyFiftyEligible(currentItem.question.content),
                used: powerUsed("FIFTY_FIFTY"),
              }}
              shield={{ eligible: true, used: powerUsed("SHIELD") }}
              skip={{
                eligible: unresolvedInQuest > 1,
                used: powerUsed("SKIP"),
              }}
              powersLocked={
                submitting || feedback !== null || chargedStrike !== null
              }
              spending={spendingPower}
              crit={lastCrit}
              charged={chargedStrike ? { crit: chargedStrike.crit } : null}
              onAttack={unleashAttack}
              sfxMuted={sfx.muted}
              onToggleSfx={sfx.toggleMuted}
              theme={effectiveTheme}
              onUsePower={handleSpendPower}
            >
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
                eliminatedOptionIds={eliminatedOptionIds}
                awaitingAttack={chargedStrike !== null}
                onSubmit={handleSubmit}
                onNext={handleNext}
                onRetry={handleRetry}
              />
            </BattleScene>
          ) : (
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
          )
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
            battle={
              questDoneEnemy
                ? {
                    enemyName: questDoneEnemy.name,
                    bestiaryKey: questDoneEnemy.bestiaryKey,
                    imageUrl: questDoneEnemy.imageUrl,
                  }
                : null
            }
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
