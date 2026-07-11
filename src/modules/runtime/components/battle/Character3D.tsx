"use client";

import { useEffect, useMemo, useRef } from "react";
import { useAnimations, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { SkeletonUtils } from "three-stdlib";

import type { Model3d } from "@/modules/runtime/bestiary3d";

/**
 * A rigged Quaternius character playing one logical action. Shared by the
 * battle stage and the 3D overworld. One-shot actions (attack/hit) return
 * to idle by themselves; death clamps on its final frame.
 */

export type ActionName = "idle" | "attack" | "hit" | "death" | "celebrate" | "move";

interface Character3DProps {
  model: Model3d;
  action: ActionName;
  position: [number, number, number];
  rotationY: number;
  scaleMultiplier?: number;
}

export function Character3D({
  model,
  action,
  position,
  rotationY,
  scaleMultiplier = 1,
}: Character3DProps) {
  // Imperative three.js animation control — opt out of the React Compiler
  // (AnimationActions are mutable by design; memoizing them breaks mixing).
  "use no memo";
  const group = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(model.file);
  // Clone so multiple instances of the same GLB animate independently.
  const cloned = useMemo(() => SkeletonUtils.clone(scene), [scene]);
  const { actions, mixer } = useAnimations(animations, group);

  useEffect(() => {
    cloned.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.castShadow = true;
      }
    });
  }, [cloned]);

  useEffect(() => {
    const clip = actions[model.clips[action]];
    if (!clip) {
      return;
    }
    const oneShot = action === "attack" || action === "hit" || action === "death";
    clip.reset();
    if (oneShot) {
      clip.setLoop(THREE.LoopOnce, 1);
      // eslint-disable-next-line react-hooks/immutability -- three.js AnimationAction is imperatively mutable by design
      clip.clampWhenFinished = true;
    } else {
      clip.setLoop(THREE.LoopRepeat, Infinity);
    }
    clip.fadeIn(0.15).play();
    return () => {
      clip.fadeOut(0.15);
    };
  }, [action, actions, model]);

  // Attack/hit snap back to idle when their clip finishes.
  useEffect(() => {
    const handle = () => {
      if (action === "death") {
        return;
      }
      const idle = actions[model.clips.idle];
      const current = actions[model.clips[action]];
      if (idle && current && current !== idle) {
        current.fadeOut(0.2);
        idle.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(0.2).play();
      }
    };
    mixer.addEventListener("finished", handle);
    return () => mixer.removeEventListener("finished", handle);
  }, [mixer, actions, action, model]);

  const scale = model.scale * scaleMultiplier;
  return (
    <group ref={group} position={position} rotation={[0, rotationY, 0]} scale={scale}>
      <primitive object={cloned} />
    </group>
  );
}
