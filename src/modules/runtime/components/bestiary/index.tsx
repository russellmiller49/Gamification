"use client";

import type { BestiaryKey } from "@/modules/runtime/bestiary";

/**
 * Original QuestForge creature sprites. Pure SVG + CSS: each creature is
 * geometric primitives with classed parts; battle states (idle/hit/defeated)
 * animate via the qf-enemy--* classes in globals.css and degrade to simple
 * fades under prefers-reduced-motion. Decorative only — battle facts are
 * conveyed as text by BattleScene — hence aria-hidden.
 */

export type SpriteState = "idle" | "hit" | "defeated";

interface SpriteProps {
  /** Accent hex from the game theme; tints the aura ring. */
  accent?: string | undefined;
}

function Gloop({ accent }: SpriteProps) {
  return (
    <>
      <ellipse cx="60" cy="104" rx="34" ry="8" fill={accent ?? "#94a3b8"} opacity="0.25" />
      <path
        className="qf-enemy__body"
        d="M28 82c0-30 12-52 32-52s32 22 32 52c0 12-14 18-32 18s-32-6-32-18z"
        fill="#34d399"
      />
      <path
        d="M36 80c0-24 9-42 24-42s24 18 24 42"
        fill="#6ee7b7"
        opacity="0.6"
      />
      <circle className="qf-enemy__eye" cx="48" cy="70" r="6" fill="#0f172a" />
      <circle className="qf-enemy__eye" cx="72" cy="70" r="6" fill="#0f172a" />
      <circle cx="50" cy="68" r="2" fill="#fff" />
      <circle cx="74" cy="68" r="2" fill="#fff" />
      <path d="M52 86q8 6 16 0" stroke="#0f172a" strokeWidth="3" fill="none" strokeLinecap="round" />
    </>
  );
}

function EmberImp({ accent }: SpriteProps) {
  return (
    <>
      <ellipse cx="60" cy="106" rx="30" ry="7" fill={accent ?? "#94a3b8"} opacity="0.25" />
      <path
        className="qf-enemy__body"
        d="M60 18c14 16 30 30 30 52a30 30 0 0 1-60 0c0-22 16-36 30-52z"
        fill="#f97316"
      />
      <path
        d="M60 40c8 10 18 18 18 30a18 18 0 0 1-36 0c0-12 10-20 18-30z"
        fill="#fbbf24"
      />
      <path d="M42 34l-8-12 14 6z" fill="#f97316" />
      <path d="M78 34l8-12-14 6z" fill="#f97316" />
      <circle className="qf-enemy__eye" cx="51" cy="72" r="4.5" fill="#7c2d12" />
      <circle className="qf-enemy__eye" cx="69" cy="72" r="4.5" fill="#7c2d12" />
      <path d="M50 86q10 8 20 0" stroke="#7c2d12" strokeWidth="3" fill="none" strokeLinecap="round" />
    </>
  );
}

function BoulderBrute({ accent }: SpriteProps) {
  return (
    <>
      <ellipse cx="60" cy="106" rx="36" ry="7" fill={accent ?? "#94a3b8"} opacity="0.25" />
      <rect className="qf-enemy__body" x="26" y="54" width="68" height="48" rx="16" fill="#78716c" />
      <rect x="34" y="26" width="52" height="40" rx="14" fill="#a8a29e" />
      <rect x="18" y="62" width="16" height="26" rx="7" fill="#a8a29e" />
      <rect x="86" y="62" width="16" height="26" rx="7" fill="#a8a29e" />
      <path d="M42 42h14M64 42h14" stroke="#57534e" strokeWidth="5" strokeLinecap="round" />
      <circle className="qf-enemy__eye" cx="49" cy="52" r="4" fill="#1c1917" />
      <circle className="qf-enemy__eye" cx="71" cy="52" r="4" fill="#1c1917" />
      <path d="M50 60h20" stroke="#57534e" strokeWidth="4" strokeLinecap="round" />
      <path d="M38 78l8 4M84 78l-8 4" stroke="#57534e" strokeWidth="3" strokeLinecap="round" />
    </>
  );
}

function ShadowWisp({ accent }: SpriteProps) {
  return (
    <>
      <ellipse cx="60" cy="106" rx="26" ry="6" fill={accent ?? "#94a3b8"} opacity="0.2" />
      <path
        className="qf-enemy__body"
        d="M60 22c20 0 32 16 32 36 0 24-12 30-8 44-8-6-10-8-16-4-4 3-12 3-16 0-6-4-8-2-16 4 4-14-8-20-8-44 0-20 12-36 32-36z"
        fill="#475569"
        opacity="0.85"
      />
      <path
        d="M60 34c12 0 20 10 20 24 0 14-8 20-20 20s-20-6-20-20c0-14 8-24 20-24z"
        fill="#64748b"
        opacity="0.7"
      />
      <circle className="qf-enemy__eye" cx="50" cy="60" r="5" fill="#e0f2fe" />
      <circle className="qf-enemy__eye" cx="70" cy="60" r="5" fill="#e0f2fe" />
      <circle cx="50" cy="60" r="2" fill="#0f172a" />
      <circle cx="70" cy="60" r="2" fill="#0f172a" />
    </>
  );
}

function ThornCrawler({ accent }: SpriteProps) {
  return (
    <>
      <ellipse cx="60" cy="106" rx="34" ry="7" fill={accent ?? "#94a3b8"} opacity="0.25" />
      <path d="M40 48l-10-14 16 6zM60 40l0-18 8 16zM80 48l10-14-16 6z" fill="#166534" />
      <ellipse className="qf-enemy__body" cx="60" cy="74" rx="34" ry="26" fill="#22c55e" />
      <ellipse cx="60" cy="70" rx="24" ry="16" fill="#4ade80" opacity="0.7" />
      <path d="M30 92l-10 10M44 98l-6 12M76 98l6 12M90 92l10 10" stroke="#166534" strokeWidth="4" strokeLinecap="round" />
      <circle className="qf-enemy__eye" cx="50" cy="70" r="4.5" fill="#052e16" />
      <circle className="qf-enemy__eye" cx="70" cy="70" r="4.5" fill="#052e16" />
      <path d="M52 82q8 5 16 0" stroke="#052e16" strokeWidth="3" fill="none" strokeLinecap="round" />
    </>
  );
}

function FrostFang({ accent }: SpriteProps) {
  return (
    <>
      <ellipse cx="60" cy="106" rx="30" ry="7" fill={accent ?? "#94a3b8"} opacity="0.25" />
      <path
        className="qf-enemy__body"
        d="M60 16l34 30-10 44H36L26 46z"
        fill="#38bdf8"
      />
      <path d="M60 26l24 22-8 34H44l-8-34z" fill="#7dd3fc" opacity="0.7" />
      <path d="M48 78l5 12 5-12zM62 78l5 12 5-12z" fill="#f0f9ff" />
      <circle className="qf-enemy__eye" cx="49" cy="58" r="4.5" fill="#0c4a6e" />
      <circle className="qf-enemy__eye" cx="71" cy="58" r="4.5" fill="#0c4a6e" />
      <path d="M40 20l-6-10M80 20l6-10" stroke="#38bdf8" strokeWidth="4" strokeLinecap="round" />
    </>
  );
}

function StormEye({ accent }: SpriteProps) {
  return (
    <>
      <ellipse cx="60" cy="106" rx="30" ry="6" fill={accent ?? "#94a3b8"} opacity="0.2" />
      <path
        className="qf-enemy__body"
        d="M32 68a18 18 0 0 1 4-35 22 22 0 0 1 42-4 16 16 0 0 1 10 30 14 14 0 0 1-14 15H44a16 16 0 0 1-12-6z"
        fill="#64748b"
      />
      <circle className="qf-enemy__eye" cx="60" cy="52" r="13" fill="#f8fafc" />
      <circle cx="60" cy="52" r="7" fill="#334155" />
      <circle cx="62" cy="50" r="2.5" fill="#f8fafc" />
      <path className="qf-enemy__bolt" d="M56 76l12-2-8 14 14-4-18 22 4-14-12 2z" fill="#facc15" />
    </>
  );
}

function VoidSerpent({ accent }: SpriteProps) {
  return (
    <>
      <ellipse cx="60" cy="108" rx="38" ry="7" fill={accent ?? "#94a3b8"} opacity="0.25" />
      <path
        className="qf-enemy__body"
        d="M26 96c-6-18 10-24 26-24s30-2 30-14-12-16-24-14c-10 2-20-2-20-12S48 16 60 16c20 0 36 10 36 30S78 76 62 78s-26 6-22 18z"
        fill="none"
        stroke="#312e81"
        strokeWidth="17"
        strokeLinecap="round"
      />
      <path
        d="M26 96c-6-18 10-24 26-24s30-2 30-14-12-16-24-14c-10 2-20-2-20-12S48 16 60 16c20 0 36 10 36 30S78 76 62 78s-26 6-22 18z"
        fill="none"
        stroke="#6366f1"
        strokeWidth="8"
        strokeLinecap="round"
        opacity="0.65"
      />
      <path d="M18 98c2-8 12-10 18-6l-6 12z" fill="#312e81" />
      <circle className="qf-enemy__eye" cx="26" cy="94" r="3.5" fill="#c7d2fe" />
      <path d="M14 104l-6 6M20 108l-2 8" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round" />
    </>
  );
}

const SPRITES: Record<BestiaryKey, (props: SpriteProps) => React.ReactNode> = {
  gloop: Gloop,
  "ember-imp": EmberImp,
  "boulder-brute": BoulderBrute,
  "shadow-wisp": ShadowWisp,
  "thorn-crawler": ThornCrawler,
  "frost-fang": FrostFang,
  "storm-eye": StormEye,
  "void-serpent": VoidSerpent,
};

export function BestiarySprite({
  bestiaryKey,
  state,
  accent,
  className,
}: {
  bestiaryKey: BestiaryKey;
  state: SpriteState;
  accent?: string | undefined;
  className?: string;
}) {
  const Sprite = SPRITES[bestiaryKey];
  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden="true"
      focusable="false"
      className={`qf-enemy qf-enemy--${state} ${className ?? ""}`}
    >
      <Sprite accent={accent} />
    </svg>
  );
}
