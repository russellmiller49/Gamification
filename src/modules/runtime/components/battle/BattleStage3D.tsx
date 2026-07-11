"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows, Html, Sparkles, useGLTF } from "@react-three/drei";
import type * as THREE from "three";

import type { BestiaryKey } from "@/modules/runtime/bestiary";
import { BESTIARY_3D, HERO_3D } from "@/modules/runtime/bestiary3d";
import {
  Character3D,
  type ActionName,
} from "@/modules/runtime/components/battle/Character3D";

/**
 * The 3D battle arena: learner's hero vs the quest's creature, both rigged
 * Quaternius models with real animation clips. Purely decorative — every
 * battle fact is mirrored as DOM text by BattleScene — so the whole canvas
 * is aria-hidden. Mounted only when WebGL is available and the user hasn't
 * asked for reduced motion.
 */

export type StageEvent = "hit" | "wear" | "strike" | null;

interface BattleStage3DProps {
  enemyKey: BestiaryKey;
  event: StageEvent;
  eventNonce: number;
  defeated: boolean;
  crit: boolean;
  /** A strike is charged — the hero crackles with energy until unleashed. */
  charging?: boolean;
  /** Theme accent hex — tints ground + effects. */
  accent?: string | undefined;
}

/** Lunge the attacker toward the target and back during an attack. */
function Lunge({
  children,
  active,
  direction,
  nonce,
}: {
  children: React.ReactNode;
  active: boolean;
  direction: 1 | -1;
  nonce: number;
}) {
  const group = useRef<THREE.Group>(null);
  const startRef = useRef(0);
  useEffect(() => {
    if (active) {
      startRef.current = performance.now();
    }
  }, [active, nonce]);
  useFrame(() => {
    if (!group.current) {
      return;
    }
    let x = 0;
    if (active) {
      const t = (performance.now() - startRef.current) / 1000;
      if (t < 0.25) {
        x = (t / 0.25) * 1.1 * direction;
      } else if (t < 0.35) {
        x = 1.1 * direction;
      } else if (t < 0.6) {
        x = (1 - (t - 0.35) / 0.25) * 1.1 * direction;
      }
    }
    group.current.position.x += (x - group.current.position.x) * 0.5;
  });
  return <group ref={group}>{children}</group>;
}

/** Camera with idle sway and an impact punch keyed by nonce. */
function CameraRig({
  punch,
  punchNonce,
  strong,
}: {
  punch: boolean;
  punchNonce: number;
  strong: boolean;
}) {
  const punchStart = useRef(0);
  useEffect(() => {
    if (punch) {
      punchStart.current = performance.now();
    }
  }, [punch, punchNonce]);
  useFrame(({ camera, clock }) => {
    const t = clock.elapsedTime;
    let shakeX = 0;
    let shakeY = 0;
    let zoom = 0;
    if (punch) {
      const elapsed = (performance.now() - punchStart.current) / 1000;
      const strength = strong ? 0.16 : 0.08;
      if (elapsed < 0.35) {
        const decay = 1 - elapsed / 0.35;
        shakeX = Math.sin(elapsed * 70) * strength * decay;
        shakeY = Math.cos(elapsed * 55) * strength * 0.6 * decay;
        zoom = strong ? 0.5 * decay : 0.25 * decay;
      }
    }
    camera.position.x = Math.sin(t * 0.4) * 0.12 + shakeX;
    camera.position.y = 1.7 + Math.sin(t * 0.8) * 0.04 + shakeY;
    camera.position.z = 5.4 - zoom;
    camera.lookAt(0, 0.9, 0);
  });
  return null;
}

function StageScene({
  enemyKey,
  event,
  eventNonce,
  defeated,
  crit,
  charging = false,
  accent,
}: BattleStage3DProps) {
  const enemyModel = BESTIARY_3D[enemyKey];
  const [heroAction, setHeroAction] = useState<ActionName>("idle");
  const [enemyAction, setEnemyAction] = useState<ActionName>(
    defeated ? "death" : "idle",
  );
  const [impact, setImpact] = useState(false);
  const [heroLunge, setHeroLunge] = useState(false);
  const [enemyLunge, setEnemyLunge] = useState(false);

  useEffect(() => {
    // Every step is timer-driven — no synchronous setState in the effect.
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, step: () => void) => {
      timers.push(setTimeout(step, ms));
    };
    if (defeated && event === null) {
      at(0, () => {
        setEnemyAction("death");
        setHeroAction("celebrate");
      });
    } else if (event === "hit") {
      at(0, () => {
        setHeroAction("attack");
        setHeroLunge(true);
      });
      at(320, () => {
        setEnemyAction(defeated ? "death" : "hit");
        setImpact(true);
        if (defeated) {
          setHeroAction("celebrate");
        }
      });
      at(650, () => setHeroLunge(false));
      at(900, () => setImpact(false));
    } else if (event === "strike") {
      at(0, () => {
        setEnemyAction("attack");
        setEnemyLunge(true);
      });
      at(320, () => setHeroAction("hit"));
      at(650, () => setEnemyLunge(false));
    } else if (event === "wear") {
      at(0, () => {
        setEnemyAction("attack");
        setEnemyLunge(true);
      });
      at(500, () => setEnemyLunge(false));
      at(600, () => {
        setEnemyAction(defeated ? "death" : "hit");
        setImpact(true);
      });
      at(1100, () => setImpact(false));
    }
    return () => timers.forEach(clearTimeout);
  }, [event, eventNonce, defeated]);

  const groundColor = accent ?? "#6366f1";

  return (
    <>
      <ambientLight intensity={1.6} />
      <hemisphereLight args={["#ffffff", "#334155", 1.2]} />
      <directionalLight
        position={[3.5, 6, 4]}
        intensity={3.2}
        castShadow
        shadow-mapSize={[1024, 1024]}
      />
      <directionalLight position={[-4, 3, -3]} intensity={1.1} />
      {/* Accent rim glow between the fighters lifts them off dark themes. */}
      <pointLight position={[0, 2.2, 1.6]} intensity={14} color={groundColor} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <circleGeometry args={[4.2, 48]} />
        <meshStandardMaterial color={groundColor} transparent opacity={0.3} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]}>
        <ringGeometry args={[4.0, 4.2, 48]} />
        <meshStandardMaterial color={groundColor} transparent opacity={0.4} />
      </mesh>
      <ContactShadows opacity={0.35} scale={9} blur={2.4} far={3} />

      <Lunge active={heroLunge} direction={1} nonce={eventNonce}>
        <Character3D
          model={HERO_3D}
          action={heroAction}
          position={[-1.7, 0, 0]}
          rotationY={Math.PI / 2}
        />
        {charging ? (
          <group position={[-1.7, 1.0, 0]}>
            <Sparkles count={26} scale={1.8} size={7} speed={2.2} color="#facc15" />
            <pointLight intensity={10} distance={4} color="#facc15" />
          </group>
        ) : null}
      </Lunge>
      <Lunge active={enemyLunge} direction={-1} nonce={eventNonce}>
        <Character3D
          model={enemyModel}
          action={enemyAction}
          position={[1.7, enemyModel.yOffset, 0]}
          rotationY={-Math.PI / 2}
        />
      </Lunge>

      {impact ? (
        <group position={[1.4, 1.1, 0]}>
          <Sparkles
            count={crit ? 34 : 16}
            scale={crit ? 2.4 : 1.4}
            size={crit ? 9 : 5}
            speed={1.6}
            color={crit ? "#facc15" : "#ffffff"}
          />
          <Html center zIndexRange={[10, 0]}>
            <span
              className="qf-damage-number text-2xl font-black"
              style={{
                color: crit ? "#facc15" : "#fb7185",
                textShadow: "0 1px 6px rgba(0,0,0,.5)",
              }}
            >
              {event === "wear" ? "tired!" : crit ? "-2 CRIT!" : "-1"}
            </span>
          </Html>
        </group>
      ) : null}

      <CameraRig punch={impact} punchNonce={eventNonce} strong={crit} />
    </>
  );
}

export default function BattleStage3D(props: BattleStage3DProps) {
  return (
    <div aria-hidden="true" className="h-56 w-full sm:h-64">
      <Canvas
        flat
        shadows
        dpr={[1, 1.75]}
        camera={{ position: [0, 1.7, 5.4], fov: 38 }}
        gl={{ alpha: true, antialias: true }}
        style={{ background: "transparent" }}
      >
        <Suspense fallback={null}>
          <StageScene {...props} />
        </Suspense>
      </Canvas>
    </div>
  );
}

// Warm the cache for the hero — enemies stream per quest.
useGLTF.preload(HERO_3D.file);
