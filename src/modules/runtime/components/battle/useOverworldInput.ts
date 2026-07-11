"use client";

import { useCallback, useEffect, useRef } from "react";

import type { KeysState } from "@/modules/runtime/overworld";

/**
 * Overworld input: WASD/arrow keys while the world wrapper has focus, plus
 * a tap-to-walk target set by the render layer (pointer on the ground
 * plane). Everything lives in refs — the frame loop reads them directly,
 * and no listener ever calls setState (react-compiler safe, zero rerenders
 * while walking).
 */

const KEY_MAP: Record<string, keyof KeysState> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  W: "up",
  s: "down",
  S: "down",
  a: "left",
  A: "left",
  d: "right",
  D: "right",
};

export function useOverworldInput(enabled: boolean): {
  keysRef: React.RefObject<KeysState>;
  targetRef: React.RefObject<{ x: number; z: number } | null>;
  /** Callback ref for the focusable wrapper div. */
  attach: (element: HTMLDivElement | null) => void;
} {
  const keysRef = useRef<KeysState>({
    up: false,
    down: false,
    left: false,
    right: false,
  });
  const targetRef = useRef<{ x: number; z: number } | null>(null);
  const elementRef = useRef<HTMLDivElement | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  const attach = useCallback((element: HTMLDivElement | null) => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    elementRef.current = element;
    if (!element) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const key = KEY_MAP[event.key];
      if (!key) {
        return;
      }
      event.preventDefault(); // only for handled keys, only while focused
      keysRef.current[key] = true;
      targetRef.current = null; // keyboard takes over from tap-to-walk
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const key = KEY_MAP[event.key];
      if (!key) {
        return;
      }
      keysRef.current[key] = false;
    };
    const onBlur = () => {
      keysRef.current = { up: false, down: false, left: false, right: false };
    };
    element.addEventListener("keydown", onKeyDown);
    element.addEventListener("keyup", onKeyUp);
    element.addEventListener("blur", onBlur);
    cleanupRef.current = () => {
      element.removeEventListener("keydown", onKeyDown);
      element.removeEventListener("keyup", onKeyUp);
      element.removeEventListener("blur", onBlur);
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      keysRef.current = { up: false, down: false, left: false, right: false };
      targetRef.current = null;
    }
    return () => cleanupRef.current?.();
  }, [enabled]);

  return { keysRef, targetRef, attach };
}
