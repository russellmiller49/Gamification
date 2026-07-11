"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Html } from "@react-three/drei";
import type * as THREE from "three";

import type { RuntimeTheme } from "@/modules/games/themes";
import { BESTIARY_3D, HERO_3D } from "@/modules/runtime/bestiary3d";
import {
  Character3D,
  type ActionName,
} from "@/modules/runtime/components/battle/Character3D";
import { useOverworldInput } from "@/modules/runtime/components/battle/useOverworldInput";
import {
  buildOverworldNodes,
  heroSpawn,
  overworldBounds,
  OVERWORLD,
  resolveIntent,
  stepHero,
  type HeroPose,
  type OverworldNode,
} from "@/modules/runtime/overworld";
import type { QuestState } from "@/modules/runtime/plan";
import type { PlayerGameView } from "@/modules/runtime/player-view";

/**
 * The walkable overworld: drive the hero with WASD/arrows or tap-to-walk;
 * touching an open guardian starts its battle. NOTHING in-canvas is
 * interactive — the fast-travel list below the canvas is the only
 * click/keyboard surface (screen readers, keyboard users, and tests keep
 * full capability), which is precisely what lets the camera follow the
 * hero. Never reintroduce in-canvas DOM click targets.
 */

interface WalkableOverworldProps {
  view: PlayerGameView;
  questStates: QuestState[];
  theme: RuntimeTheme;
  onEnterQuest: (questId: string) => void;
}

function HeroController({
  nodes,
  keysRef,
  targetRef,
  heroXRef,
  onEncounter,
  onBlocked,
  allDone,
}: {
  nodes: OverworldNode[];
  keysRef: React.RefObject<{ up: boolean; down: boolean; left: boolean; right: boolean }>;
  targetRef: React.RefObject<{ x: number; z: number } | null>;
  heroXRef: React.RefObject<number>;
  onEncounter: (questId: string) => void;
  onBlocked: (questId: string | null) => void;
  allDone: boolean;
}) {
  "use no memo";
  const group = useRef<THREE.Group>(null);
  const bounds = useMemo(() => overworldBounds(nodes), [nodes]);
  const spawn = useMemo(() => heroSpawn(nodes), [nodes]);
  const poseRef = useRef<HeroPose>({ ...spawn, facing: Math.PI / 3 });
  const enteringRef = useRef(false);
  const lastMovingRef = useRef(false);
  const [action, setAction] = useState<ActionName>(
    allDone ? "celebrate" : "idle",
  );

  useFrame((_, delta) => {
    if (!group.current || enteringRef.current) {
      return;
    }
    const pose = poseRef.current;
    const intent = resolveIntent(keysRef.current, targetRef.current, pose);
    const outcome = stepHero(pose, intent, delta, nodes, bounds);
    poseRef.current = outcome.pose;
    heroXRef.current = outcome.pose.x;

    group.current.position.set(outcome.pose.x, 0, outcome.pose.z);
    // Ease the visible facing toward the movement direction.
    const current = group.current.rotation.y;
    let diff = outcome.pose.facing - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    group.current.rotation.y = current + diff * Math.min(1, delta * 10);

    if (
      targetRef.current &&
      Math.hypot(
        targetRef.current.x - outcome.pose.x,
        targetRef.current.z - outcome.pose.z,
      ) <= OVERWORLD.ARRIVE_EPSILON
    ) {
      targetRef.current = null;
    }

    onBlocked(outcome.blockedBy);

    // setState only on transitions — never per frame.
    if (outcome.moving !== lastMovingRef.current) {
      lastMovingRef.current = outcome.moving;
      setAction(outcome.moving ? "move" : allDone ? "celebrate" : "idle");
    }

    if (outcome.encounter) {
      enteringRef.current = true;
      onEncounter(outcome.encounter);
    }
  });

  return (
    <group ref={group} position={[spawn.x, 0, spawn.z]}>
      <Character3D
        model={HERO_3D}
        action={action}
        position={[0, 0, 0]}
        rotationY={0}
        scaleMultiplier={0.7}
      />
    </group>
  );
}

/** Camera follows the hero on x, clamped so the world edges never show. */
function FollowCamera({
  heroX,
  bounds,
}: {
  heroX: React.RefObject<number>;
  bounds: { minX: number; maxX: number };
}) {
  useFrame(({ camera }, delta) => {
    const targetX = Math.min(
      bounds.maxX - 4,
      Math.max(bounds.minX + 4, heroX.current),
    );
    camera.position.x += (targetX - camera.position.x) * Math.min(1, delta * 4);
    camera.position.y = 3.4;
    camera.position.z = 7.2;
    camera.lookAt(camera.position.x, 0.4, 0);
  });
  return null;
}

function statusLabelFor(node: OverworldNode): string {
  return node.satisfied
    ? "cleared"
    : node.unlocked
      ? node.answered > 0
        ? "in progress"
        : "ready"
      : "locked";
}

export default function WalkableOverworld({
  view,
  questStates,
  theme,
  onEnterQuest,
}: WalkableOverworldProps) {
  const nodes = useMemo(
    () => buildOverworldNodes(view, questStates),
    [view, questStates],
  );
  const bounds = useMemo(() => overworldBounds(nodes), [nodes]);
  const accent =
    (theme.accentStyle?.backgroundColor as string | undefined) ?? "#6366f1";
  const allDone = nodes.every((node) => node.satisfied);
  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.questId, node])),
    [nodes],
  );

  const { keysRef, targetRef, attach } = useOverworldInput(true);
  const spawn = useMemo(() => heroSpawn(nodes), [nodes]);
  const heroXRef = useRef(spawn.x);
  const [status, setStatus] = useState("");
  const statusRef = useRef("");
  const enterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const announce = (message: string) => {
    if (statusRef.current !== message) {
      statusRef.current = message;
      setStatus(message);
    }
  };

  const handleEncounter = (questId: string) => {
    const node = nodeById.get(questId);
    announce(`Entering battle with ${node?.enemyName ?? "the guardian"}…`);
    if (!enterTimerRef.current) {
      enterTimerRef.current = setTimeout(() => {
        enterTimerRef.current = null;
        onEnterQuest(questId);
      }, OVERWORLD.ENTER_LOCK_MS);
    }
  };

  const handleBlocked = (questId: string | null) => {
    if (!questId) {
      return;
    }
    const node = nodeById.get(questId);
    announce(
      node
        ? `${node.title} is locked — clear the previous island first.`
        : "That island is locked.",
    );
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3">
      <div
        ref={attach}
        tabIndex={0}
        role="application"
        aria-label="Overworld — use arrow keys or WASD to walk, or use the fast travel list below"
        className="h-80 w-full overflow-hidden rounded-2xl border bg-black/5 outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-white/5 sm:h-96"
      >
        <Canvas
          flat
          shadows
          dpr={[1, 1.75]}
          camera={{ position: [spawn.x, 3.4, 7.2], fov: 42 }}
          gl={{ alpha: true, antialias: true }}
          style={{ background: "transparent" }}
        >
          <Suspense fallback={null}>
            <ambientLight intensity={1.6} />
            <hemisphereLight args={["#ffffff", "#334155", 1.2]} />
            <directionalLight
              position={[4, 8, 5]}
              intensity={3.2}
              castShadow
              shadow-mapSize={[1024, 1024]}
            />
            <directionalLight position={[-5, 4, -4]} intensity={1.0} />
            <ContactShadows
              opacity={0.3}
              scale={bounds.maxX - bounds.minX + 10}
              blur={2.5}
              far={4}
            />

            {/* Tap-to-walk surface: an invisible ground plane spanning the world. */}
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              position={[0, -0.02, 0]}
              onPointerDown={(event) => {
                targetRef.current = { x: event.point.x, z: event.point.z };
              }}
            >
              <planeGeometry
                args={[bounds.maxX - bounds.minX + 12, OVERWORLD.BOUNDS_Z * 2 + 6]}
              />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>

            {/* Path segments between islands */}
            {nodes.slice(1).map((node, index) => {
              const previous = nodes[index]!;
              const midX = (previous.x + node.x) / 2;
              const midZ = (previous.z + node.z) / 2;
              const length = Math.hypot(node.x - previous.x, node.z - previous.z);
              const angle = Math.atan2(node.z - previous.z, node.x - previous.x);
              return (
                <mesh
                  key={`path-${node.questId}`}
                  position={[midX, -0.18, midZ]}
                  rotation={[0, -angle, 0]}
                >
                  <boxGeometry args={[length - 1.6, 0.08, 0.5]} />
                  <meshStandardMaterial
                    color={accent}
                    transparent
                    opacity={node.unlocked ? 0.5 : 0.15}
                  />
                </mesh>
              );
            })}

            {nodes.map((node) => {
              const model = BESTIARY_3D[node.bestiaryKey];
              return (
                <group key={node.questId} position={[node.x, 0, node.z]}>
                  <mesh position={[0, -0.25, 0]}>
                    <cylinderGeometry args={[1.25, 1.45, 0.4, 24]} />
                    <meshStandardMaterial
                      color={
                        node.satisfied
                          ? "#16a34a"
                          : node.unlocked
                            ? accent
                            : "#64748b"
                      }
                      transparent
                      opacity={node.unlocked || node.satisfied ? 0.85 : 0.45}
                    />
                  </mesh>
                  <Character3D
                    model={model}
                    action={node.satisfied ? "death" : "idle"}
                    position={[0, model.yOffset * 0.6, 0]}
                    rotationY={Math.PI}
                    scaleMultiplier={0.62}
                  />
                  {/* Decorative label — the fast-travel list is the control. */}
                  <Html
                    center
                    position={[0, 2.05, 0]}
                    zIndexRange={[20, 0]}
                    style={{ pointerEvents: "none" }}
                  >
                    <span
                      aria-hidden="true"
                      className="whitespace-nowrap rounded-full border-2 border-white/70 px-3 py-1 text-xs font-bold shadow-md"
                      style={
                        node.satisfied
                          ? { backgroundColor: "#16a34a", color: "#fff" }
                          : node.unlocked
                            ? (theme.accentStyle ?? {
                                backgroundColor: "#111827",
                                color: "#fff",
                              })
                            : { backgroundColor: "#475569", color: "#fff" }
                      }
                    >
                      {node.satisfied ? "✓ " : node.unlocked ? "" : "🔒 "}
                      {node.position}. {node.title}
                    </span>
                  </Html>
                </group>
              );
            })}

            <HeroController
              nodes={nodes}
              keysRef={keysRef}
              targetRef={targetRef}
              heroXRef={heroXRef}
              onEncounter={handleEncounter}
              onBlocked={handleBlocked}
              allDone={allDone}
            />
            <FollowCamera heroX={heroXRef} bounds={bounds} />
          </Suspense>
        </Canvas>
      </div>

      <p className="text-center text-sm opacity-80">
        Walk into a guardian to battle it — arrow keys, WASD, or tap the
        ground. Or jump straight in:
      </p>
      <p role="status" aria-live="polite" className="min-h-5 text-center text-sm font-medium">
        {status}
      </p>

      <nav aria-label="Fast travel" className="flex flex-wrap justify-center gap-2">
        {nodes.map((node) => {
          const clickable = node.unlocked && !node.satisfied;
          return (
            <button
              key={node.questId}
              type="button"
              disabled={!clickable}
              onClick={() => onEnterQuest(node.questId)}
              aria-label={`${node.title} (${node.chapterTitle}) — ${statusLabelFor(node)}`}
              className={`rounded-full border-2 border-white/70 px-3 py-1 text-xs font-bold shadow-md transition-transform enabled:hover:scale-110 disabled:opacity-70 ${theme.accentClass}`}
              style={
                node.satisfied
                  ? { backgroundColor: "#16a34a", color: "#fff" }
                  : node.unlocked
                    ? (theme.accentStyle ?? {})
                    : { backgroundColor: "#475569", color: "#fff" }
              }
            >
              {node.satisfied ? "✓ " : node.unlocked ? "" : "🔒 "}
              {node.position}. {node.title}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
