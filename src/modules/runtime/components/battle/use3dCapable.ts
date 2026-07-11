"use client";

import { useEffect, useState } from "react";

/**
 * 3D scenes want WebGL and no reduced-motion preference. Defaults to false
 * (SSR + first paint), upgrading after mount — so the 2D fallback is always
 * the initial render and no hydration mismatch is possible.
 */
export function use3dCapable(): boolean {
  const [capable, setCapable] = useState(false);
  useEffect(() => {
    // Deferred so the effect never sets state synchronously (react-compiler).
    const timer = setTimeout(() => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return;
      }
      try {
        const canvas = document.createElement("canvas");
        const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
        setCapable(Boolean(gl));
      } catch {
        setCapable(false);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  return capable;
}
