"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

import type { BestiaryKey } from "@/modules/runtime/bestiary";
import type { BattleProgress, PowerKind } from "@/modules/runtime/battle";
import { POWER_COST, TOKEN_CAP, STREAK_PER_TOKEN } from "@/modules/runtime/battle";
import type { RuntimeTheme } from "@/modules/games/themes";
import {
  BestiarySprite,
  type SpriteState,
} from "@/modules/runtime/components/bestiary";

import { use3dCapable } from "@/modules/runtime/components/battle/use3dCapable";

// Heavy three.js bundle loads only when a battle actually renders in 3D.
const BattleStage3D = dynamic(
  () => import("@/modules/runtime/components/battle/BattleStage3D"),
  { ssr: false },
);

/**
 * Battle presentation around the question card. Everything here is
 * decorative narration over the encounter engine: HP mirrors quest
 * satisfaction, "strikes" never cost the learner anything, and every visual
 * fact is also stated as text (HP numbers, token count, the aria-live status
 * line). Sprites and damage numbers are aria-hidden.
 */

export interface BattleEnemyView {
  name: string;
  bestiaryKey: BestiaryKey | null;
  imageUrl: string | null;
  imageAlt: string | null;
  taunt: string | null;
}

export type BattleEvent = "hit" | "wear" | "strike" | null;

/** Charged strikes can't stall the flow: unleash on their own after this. */
export const ATTACK_AUTO_UNLEASH_MS = 6000;
/** The 3D impact lands ~320ms into the choreography; the banner follows. */
export const FEEDBACK_DELAY_MS = 400;

export interface PowerAvailability {
  eligible: boolean;
  used: boolean;
}

interface BattleSceneProps {
  enemy: BattleEnemyView;
  hp: number;
  maxHp: number;
  battle: BattleProgress | null;
  /** One-shot animation trigger; nonce re-fires equal events. */
  event: BattleEvent;
  eventNonce: number;
  /** Show the intro taunt (before the quest's first submission). */
  showTaunt: boolean;
  fiftyFifty: PowerAvailability;
  shield: PowerAvailability;
  skip: PowerAvailability;
  /** Disable power buttons (mid-submit, feedback showing, spending…). */
  powersLocked: boolean;
  spending: boolean;
  /** Fast correct answer — the 3D stage plays the critical-hit variant. */
  crit?: boolean;
  /** A correct answer is held as a charged strike awaiting the ATTACK press. */
  charged?: { crit: boolean } | null;
  onAttack?: () => void;
  /** Test hook — production always uses ATTACK_AUTO_UNLEASH_MS. */
  autoUnleashMs?: number;
  /** Sound toggle (sound is opt-in; muted by default). */
  sfxMuted: boolean;
  onToggleSfx: () => void;
  theme: RuntimeTheme;
  onUsePower: (kind: PowerKind) => void;
  children: React.ReactNode;
}

const POWER_LABELS: Record<PowerKind, { label: string; help: string }> = {
  FIFTY_FIFTY: {
    label: "50/50",
    help: "Eliminate wrong choices on this multiple-choice question",
  },
  SHIELD: {
    label: "Shield",
    help: "One extra try on this question — use it before answering",
  },
  SKIP: {
    label: "Skip",
    help: "Set this question aside and come back to it later",
  },
};

function statusLine(
  enemyName: string,
  event: BattleEvent,
  hp: number,
  maxHp: number,
  charged: boolean,
): string {
  if (charged) {
    return `Your attack is charged — strike ${enemyName}!`;
  }
  if (event === "hit") {
    return hp === 0
      ? `Direct hit! ${enemyName} is defeated!`
      : `Direct hit! ${enemyName} takes 1 damage — ${hp} of ${maxHp} HP left.`;
  }
  if (event === "wear") {
    return hp === 0
      ? `${enemyName} wears itself out and is defeated!`
      : `${enemyName} wears itself out — ${hp} of ${maxHp} HP left.`;
  }
  if (event === "strike") {
    return `${enemyName} strikes back — you're unharmed. The battle continues.`;
  }
  return `${enemyName} has ${hp} of ${maxHp} HP.`;
}

export function BattleScene({
  enemy,
  hp,
  maxHp,
  battle,
  event,
  eventNonce,
  showTaunt,
  fiftyFifty,
  shield,
  skip,
  powersLocked,
  spending,
  crit = false,
  charged = null,
  onAttack,
  autoUnleashMs = ATTACK_AUTO_UNLEASH_MS,
  sfxMuted,
  onToggleSfx,
  theme,
  onUsePower,
  children,
}: BattleSceneProps) {
  const capable3d = use3dCapable();
  // Custom uploaded art has no rig — those enemies keep the 2D panel.
  const stage3d = capable3d && enemy.bestiaryKey !== null && !enemy.imageUrl;
  const [confirming, setConfirming] = useState<PowerKind | null>(null);
  useEffect(() => {
    if (!confirming) {
      return;
    }
    const timer = setTimeout(() => setConfirming(null), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);

  // A charged strike can never stall the battle: unleash on a timer if the
  // learner doesn't press ATTACK (accessibility + test determinism).
  useEffect(() => {
    if (!charged || !onAttack) {
      return;
    }
    const timer = setTimeout(onAttack, autoUnleashMs);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retrigger only on charge changes
  }, [charged, autoUnleashMs]);

  const defeated = hp === 0;
  const spriteState: SpriteState = defeated
    ? "defeated"
    : event === "hit" || event === "wear"
      ? "hit"
      : "idle";
  const accent = theme.accentStyle?.backgroundColor as string | undefined;
  const hpPercent = maxHp > 0 ? Math.round((hp / maxHp) * 100) : 0;
  const tokens = battle?.tokensAvailable ?? 0;
  const streakToNext = battle
    ? STREAK_PER_TOKEN - (battle.streak % STREAK_PER_TOKEN)
    : STREAK_PER_TOKEN;

  function powerButton(kind: PowerKind, availability: PowerAvailability) {
    const meta = POWER_LABELS[kind];
    const disabled =
      powersLocked ||
      spending ||
      defeated ||
      availability.used ||
      !availability.eligible ||
      tokens < POWER_COST;
    const isConfirming = confirming === kind;
    return (
      <button
        key={kind}
        type="button"
        disabled={disabled}
        aria-label={
          availability.used
            ? `${meta.label} — already used on this question`
            : isConfirming
              ? `Confirm: use ${meta.label} for ${POWER_COST} token`
              : `${meta.label} — costs ${POWER_COST} token. ${meta.help}`
        }
        title={meta.help}
        onClick={() => {
          if (isConfirming) {
            setConfirming(null);
            onUsePower(kind);
          } else {
            setConfirming(kind);
          }
        }}
        className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-opacity disabled:opacity-35 ${
          isConfirming ? `${theme.accentClass}` : "bg-black/5 dark:bg-white/10"
        }`}
        style={isConfirming ? theme.accentStyle : undefined}
      >
        {availability.used
          ? `${meta.label} ✓`
          : isConfirming
            ? `Confirm −${POWER_COST}⚡`
            : meta.label}
      </button>
    );
  }

  return (
    <div className="w-full max-w-xl space-y-3">
      <section
        aria-label="Battle"
        className="overflow-hidden rounded-2xl border bg-black/5 dark:bg-white/5"
      >
        {stage3d && enemy.bestiaryKey ? (
          <BattleStage3D
            enemyKey={enemy.bestiaryKey}
            event={event}
            eventNonce={eventNonce}
            defeated={defeated}
            crit={crit}
            charging={charged !== null}
            accent={accent}
          />
        ) : null}
        <div className="p-4">
          <div className="flex items-center gap-4">
            {!stage3d ? (
              <div
                className={`relative h-28 w-28 shrink-0 sm:h-32 sm:w-32 ${
                  charged ? "qf-charged" : ""
                }`}
              >
                {enemy.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived storage URL
                  <img
                    src={enemy.imageUrl}
                    alt=""
                    aria-hidden="true"
                    className={`qf-enemy qf-enemy--${spriteState} h-full w-full rounded-xl object-contain`}
                    key={`img:${eventNonce}`}
                  />
                ) : enemy.bestiaryKey ? (
                  <span key={`sprite:${eventNonce}`} className="block h-full w-full">
                    <BestiarySprite
                      bestiaryKey={enemy.bestiaryKey}
                      state={spriteState}
                      accent={accent}
                    />
                  </span>
                ) : null}
                {event === "hit" || event === "wear" ? (
                  <span
                    key={`dmg:${eventNonce}`}
                    aria-hidden="true"
                    className="qf-damage-number pointer-events-none absolute -top-1 right-0 text-lg font-black text-rose-500"
                  >
                    {event === "hit" ? "-1" : "tired!"}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <p className="truncate text-base font-bold">{enemy.name}</p>
                <p className="whitespace-nowrap text-sm font-semibold tabular-nums">
                  HP {hp} / {maxHp}
                </p>
              </div>
              <div
                role="progressbar"
                aria-label={`${enemy.name} health`}
                aria-valuenow={hp}
                aria-valuemin={0}
                aria-valuemax={maxHp}
                className="h-3 w-full overflow-hidden rounded-full bg-black/15 dark:bg-white/15"
              >
                <div
                  className="qf-hp-fill h-full rounded-full bg-rose-500"
                  style={{ width: `${hpPercent}%` }}
                />
              </div>
              {showTaunt && enemy.taunt && !defeated ? (
                <p className="rounded-lg border bg-background/70 px-2.5 py-1.5 text-xs italic">
                  “{enemy.taunt}”
                </p>
              ) : null}
            </div>
          </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
          <span
            className="text-xs font-semibold"
            aria-label={`${tokens} power tokens available`}
          >
            ⚡ {tokens}
            <span className="ml-1 font-normal opacity-70">
              {tokens >= TOKEN_CAP
                ? "(max)"
                : battle && battle.streak > 0
                  ? `· streak ${battle.streak} (${streakToNext} to next token)`
                  : `· ${STREAK_PER_TOKEN} first-try streak = 1 token`}
            </span>
          </span>
          <button
            type="button"
            onClick={onToggleSfx}
            aria-pressed={!sfxMuted}
            aria-label={sfxMuted ? "Turn sound on" : "Turn sound off"}
            title={sfxMuted ? "Sound off" : "Sound on"}
            className="rounded-md border px-2 py-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {sfxMuted ? "🔇" : "🔊"}
          </button>
          <span className="flex-1" />
          {charged && onAttack ? (
            <button
              type="button"
              autoFocus
              onClick={onAttack}
              aria-label="Attack — unleash your charged strike"
              className={`qf-attack-ready rounded-md px-4 py-1.5 text-sm font-black tracking-wide focus-visible:outline-2 focus-visible:outline-offset-2 ${theme.accentClass}`}
              style={theme.accentStyle}
            >
              ⚡ {charged.crit ? "CRIT ATTACK!" : "Attack!"}
            </button>
          ) : (
            <>
              {powerButton("FIFTY_FIFTY", fiftyFifty)}
              {powerButton("SHIELD", shield)}
              {powerButton("SKIP", skip)}
            </>
          )}
        </div>

        <p role="status" aria-live="polite" className="mt-2 text-xs opacity-80">
          {statusLine(enemy.name, event, hp, maxHp, charged !== null)}
        </p>
        </div>
      </section>

      <div
        key={`frame:${event === "strike" ? eventNonce : "steady"}`}
        className={event === "strike" ? "qf-strike-frame" : undefined}
      >
        {children}
      </div>
    </div>
  );
}
