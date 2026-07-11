"use client";

import { useEffect, useRef, useState } from "react";

import { TITLE_LOOP, VIDEO_LOAD_TIMEOUT_MS } from "@/modules/runtime/cinematics";

/**
 * Full-screen boss-intro cinematic. Defensive by design: the video file may
 * not exist — onError, a stalled load (timeout before canplay), or the end
 * of playback all resolve to onDone, and nothing renders until the video
 * can actually play (no black flash for missing files). Escape or the
 * auto-focused Skip button bail out immediately.
 */
/**
 * Ambient looping video behind the start screen. Pure decoration: hidden
 * until it can actually play, invisible to assistive tech, gone entirely
 * when the file doesn't exist or the user prefers reduced motion.
 */
export function TitleLoopBackdrop() {
  const [ready, setReady] = useState(false);
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => {
      setReduced(
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      );
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  if (reduced) {
    return null;
  }
  return (
    <video
      src={TITLE_LOOP}
      autoPlay
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 -z-10 h-full w-full object-cover transition-opacity duration-700 ${
        ready ? "opacity-25" : "opacity-0"
      }`}
      onCanPlay={() => setReady(true)}
      onError={(event) => {
        (event.currentTarget as HTMLVideoElement).style.display = "none";
      }}
    />
  );
}

export function BossIntro({
  src,
  enemyName,
  onDone,
}: {
  src: string;
  enemyName: string;
  onDone: () => void;
}) {
  const [ready, setReady] = useState(false);
  const doneRef = useRef(false);

  const finish = () => {
    if (!doneRef.current) {
      doneRef.current = true;
      onDone();
    }
  };

  // Stalled-load guard: some 404 paths buffer forever instead of erroring.
  useEffect(() => {
    if (ready) {
      return;
    }
    const timer = setTimeout(finish, VIDEO_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- finish is stable via doneRef
  }, [ready]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        finish();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- finish is stable via doneRef
  }, []);

  return (
    <div
      role="dialog"
      aria-label={`${enemyName} appears — intro cinematic`}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black ${
        ready ? "" : "pointer-events-none opacity-0"
      }`}
    >
      <video
        src={src}
        autoPlay
        muted
        playsInline
        preload="auto"
        className="h-full w-full object-contain"
        onCanPlay={() => setReady(true)}
        onEnded={finish}
        onError={finish}
      />
      <p className="absolute bottom-16 left-1/2 -translate-x-1/2 text-2xl font-black tracking-wide text-white drop-shadow-lg">
        {enemyName}
      </p>
      <button
        type="button"
        autoFocus
        onClick={finish}
        className="absolute right-4 top-4 rounded-md border border-white/40 bg-black/50 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Skip intro
      </button>
    </div>
  );
}
