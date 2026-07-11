"use client";

import { Suspense, useMemo } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Html } from "@react-three/drei";

import type { RuntimeTheme } from "@/modules/games/themes";
import { BESTIARY, type BestiaryKey } from "@/modules/runtime/bestiary";
import { BESTIARY_3D, HERO_3D } from "@/modules/runtime/bestiary3d";
import { defaultEnemyFor } from "@/modules/runtime/battle";
import { Character3D } from "@/modules/runtime/components/battle/Character3D";
import type { QuestState } from "@/modules/runtime/plan";
import type { PlayerGameView } from "@/modules/runtime/player-view";

/**
 * The 3D overworld: each quest is a floating island along a winding path,
 * guarded by its creature (slumped once defeated). The learner's hero stands
 * at the frontier. The visible world is decorative — each island carries a
 * real DOM <button> (via drei Html), so keyboard and screen-reader flows are
 * exactly as capable as the 2D map.
 */

interface QuestNode3D {
  questId: string;
  title: string;
  chapterTitle: string;
  position: number;
  unlocked: boolean;
  satisfied: boolean;
  answered: number;
  bestiaryKey: BestiaryKey;
  enemyName: string;
  x: number;
  z: number;
}

function buildNodes(
  view: PlayerGameView,
  questStates: QuestState[],
): QuestNode3D[] {
  const stateByQuest = new Map(questStates.map((s) => [s.questId, s]));
  const nodes: QuestNode3D[] = [];
  let previousSatisfied = true;
  let index = 0;
  const total = view.chapters.reduce(
    (sum, chapter) => sum + chapter.quests.length,
    0,
  );
  for (const chapter of view.chapters) {
    for (const quest of chapter.quests) {
      const state = stateByQuest.get(quest.id);
      const satisfied = state?.satisfied ?? false;
      const fallback = defaultEnemyFor(quest.id);
      const bestiaryKey =
        (quest.enemy?.bestiaryKey as BestiaryKey | null) ?? fallback.bestiaryKey;
      nodes.push({
        questId: quest.id,
        title: quest.title,
        chapterTitle: chapter.title,
        position: index + 1,
        unlocked: previousSatisfied,
        satisfied,
        answered: state?.answered ?? 0,
        bestiaryKey,
        enemyName:
          quest.enemy?.name ?? BESTIARY[bestiaryKey]?.defaultName ?? fallback.name,
        x: (index - (total - 1) / 2) * 3.0,
        z: Math.sin(index * 1.25) * 1.3,
      });
      previousSatisfied = previousSatisfied && satisfied;
      index += 1;
    }
  }
  return nodes;
}

// Static camera: island labels are real buttons, and moving click targets
// are hostile to both pointers and Playwright. The creatures' idle
// animations keep the scene alive.
function OverworldCamera({ width }: { width: number }) {
  useFrame(({ camera }) => {
    camera.position.x = 0;
    camera.position.y = 3.4;
    camera.position.z = Math.max(6.5, width * 0.62 + 3.5);
    camera.lookAt(0, 0.4, 0);
  });
  return null;
}

function Overworld({
  nodes,
  accent,
  onEnterQuest,
  theme,
}: {
  nodes: QuestNode3D[];
  accent: string;
  onEnterQuest: (questId: string) => void;
  theme: RuntimeTheme;
}) {
  const heroNode =
    nodes.find((node) => node.unlocked && !node.satisfied) ??
    nodes[nodes.length - 1];
  const allDone = nodes.every((node) => node.satisfied);
  const width = (nodes.length - 1) * 3.0;

  return (
    <>
      <ambientLight intensity={1.6} />
      <hemisphereLight args={["#ffffff", "#334155", 1.2]} />
      <directionalLight
        position={[4, 8, 5]}
        intensity={3.2}
        castShadow
        shadow-mapSize={[1024, 1024]}
      />
      <directionalLight position={[-5, 4, -4]} intensity={1.0} />
      <ContactShadows opacity={0.3} scale={width + 10} blur={2.5} far={4} />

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
        const stateLabel = node.satisfied
          ? "cleared"
          : node.unlocked
            ? node.answered > 0
              ? "in progress"
              : "ready"
            : "locked";
        const clickable = node.unlocked && !node.satisfied;
        return (
          <group key={node.questId} position={[node.x, 0, node.z]}>
            <mesh
              position={[0, -0.25, 0]}
              onClick={clickable ? () => onEnterQuest(node.questId) : undefined}
              onPointerOver={(event) => {
                if (clickable) {
                  (event.object as { cursor?: string }).cursor = "pointer";
                  document.body.style.cursor = "pointer";
                }
              }}
              onPointerOut={() => {
                document.body.style.cursor = "";
              }}
            >
              <cylinderGeometry args={[1.25, 1.45, 0.4, 24]} />
              <meshStandardMaterial
                color={node.satisfied ? "#16a34a" : node.unlocked ? accent : "#64748b"}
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
            <Html center position={[0, 2.05, 0]} zIndexRange={[20, 0]}>
              <button
                type="button"
                disabled={!clickable}
                onClick={() => onEnterQuest(node.questId)}
                aria-label={`${node.title} (${node.chapterTitle}) — ${stateLabel}`}
                className={`whitespace-nowrap rounded-full border-2 border-white/70 px-3 py-1 text-xs font-bold shadow-md transition-transform enabled:hover:scale-110 ${theme.accentClass}`}
                style={{
                  ...(node.satisfied
                    ? { backgroundColor: "#16a34a", color: "#fff" }
                    : node.unlocked
                      ? (theme.accentStyle ?? {})
                      : { backgroundColor: "#475569", color: "#fff" }),
                }}
              >
                {node.satisfied ? "✓ " : node.unlocked ? "" : "🔒 "}
                {node.position}. {node.title}
              </button>
            </Html>
          </group>
        );
      })}

      {heroNode ? (
        <Character3D
          model={HERO_3D}
          action={allDone ? "celebrate" : "idle"}
          position={[heroNode.x - 1.5, 0, heroNode.z + 1.1]}
          rotationY={Math.PI / 3}
          scaleMultiplier={0.7}
        />
      ) : null}

      <OverworldCamera width={width} />
    </>
  );
}

export default function QuestMap3D({
  view,
  questStates,
  theme,
  onEnterQuest,
}: {
  view: PlayerGameView;
  questStates: QuestState[];
  theme: RuntimeTheme;
  onEnterQuest: (questId: string) => void;
}) {
  const nodes = useMemo(
    () => buildNodes(view, questStates),
    [view, questStates],
  );
  const accent =
    (theme.accentStyle?.backgroundColor as string | undefined) ?? "#6366f1";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3">
      <div className="h-72 w-full overflow-hidden rounded-2xl border bg-black/5 dark:bg-white/5 sm:h-80">
        <Canvas
          flat
          shadows
          dpr={[1, 1.75]}
          camera={{ position: [0, 3.4, 8], fov: 42 }}
          gl={{ alpha: true, antialias: true }}
          style={{ background: "transparent" }}
        >
          <Suspense fallback={null}>
            <Overworld
              nodes={nodes}
              accent={accent}
              onEnterQuest={onEnterQuest}
              theme={theme}
            />
          </Suspense>
        </Canvas>
      </div>
      <p className="text-center text-sm opacity-80">
        Pick an unlocked island to battle its guardian.
      </p>
    </div>
  );
}
