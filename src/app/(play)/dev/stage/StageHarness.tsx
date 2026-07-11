"use client";

import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";

import type { BestiaryKey } from "@/modules/runtime/bestiary";
import { BESTIARY_3D } from "@/modules/runtime/bestiary3d";
import { Character3D } from "@/modules/runtime/components/battle/Character3D";

/**
 * Art-capture harness: one creature, centered and idle, on the arena disc
 * at 1280x720 — framed as a seed image for image-to-video cinematics.
 */
export function StageHarness({
  enemyKey,
  rotation,
}: {
  enemyKey: BestiaryKey;
  rotation: number;
}) {
  const model = BESTIARY_3D[enemyKey];
  return (
    <div
      data-stage-ready
      style={{ width: 1280, height: 720, background: "#0b1026" }}
    >
      <Canvas
        flat
        shadows
        dpr={1}
        camera={{ position: [0, 2.4, 10], fov: 40 }}
        gl={{ antialias: true }}
        style={{ background: "transparent" }}
        onCreated={({ camera }) => camera.lookAt(0, 1.6, 0)}
      >
        <Suspense fallback={null}>
          <ambientLight intensity={1.6} />
          <hemisphereLight args={["#ffffff", "#334155", 1.2]} />
          <directionalLight
            position={[3.5, 6, 4]}
            intensity={3.2}
            castShadow
            shadow-mapSize={[1024, 1024]}
          />
          <directionalLight position={[-4, 3, -3]} intensity={1.1} />
          <pointLight position={[0, 2.2, 2.2]} intensity={14} color="#38bdf8" />

          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
            <circleGeometry args={[4.2, 48]} />
            <meshStandardMaterial color="#38bdf8" transparent opacity={0.3} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]}>
            <ringGeometry args={[4.0, 4.2, 48]} />
            <meshStandardMaterial color="#38bdf8" transparent opacity={0.4} />
          </mesh>
          <ContactShadows opacity={0.35} scale={9} blur={2.4} far={3} />

          <Character3D
            model={model}
            action="idle"
            position={[0, model.yOffset, 0]}
            rotationY={rotation}
            scaleMultiplier={0.9}
          />
        </Suspense>
      </Canvas>
    </div>
  );
}
