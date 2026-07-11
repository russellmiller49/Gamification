"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Battle sound effects. Muted by default — sound is opt-in via the 🔊
 * toggle (persisted). Every play() call originates from a user-gesture
 * handler (submit/attack/next), so autoplay policy is never an issue.
 * Elements are created lazily on first use and pooled per sound.
 */

export type SfxName =
  | "charge"
  | "attack"
  | "impact"
  | "crit"
  | "counter"
  | "victory";

const MUTE_KEY = "qf:sfx-muted";

export function useSfx(): {
  muted: boolean;
  toggleMuted: () => void;
  play: (name: SfxName) => void;
} {
  const [muted, setMuted] = useState(true);
  const poolRef = useRef<Map<SfxName, HTMLAudioElement>>(new Map());
  const mutedRef = useRef(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      const stored = window.localStorage.getItem(MUTE_KEY);
      if (stored === "false") {
        setMuted(false);
        mutedRef.current = false;
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const toggleMuted = useCallback(() => {
    setMuted((previous) => {
      const next = !previous;
      mutedRef.current = next;
      try {
        window.localStorage.setItem(MUTE_KEY, String(next));
      } catch {
        // Private mode — the toggle still works for this page load.
      }
      return next;
    });
  }, []);

  const play = useCallback((name: SfxName) => {
    if (mutedRef.current || typeof window === "undefined") {
      return;
    }
    let element = poolRef.current.get(name);
    if (!element) {
      element = new Audio(`/sfx/${name}.wav`);
      element.volume = 0.5;
      poolRef.current.set(name, element);
    }
    element.currentTime = 0;
    void element.play().catch(() => {
      // Missing file or blocked playback — sound is always optional.
    });
  }, []);

  return { muted, toggleMuted, play };
}
