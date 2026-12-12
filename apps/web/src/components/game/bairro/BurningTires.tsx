"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";

const TIRE_POSITIONS: ReadonlyArray<[number, number]> = [
  [-18, -11.5],
  [2, -24.5],
  [17, 13.5],
  [-38, 13.5],
];

function BurningTireStack({ x, z, seed, lights }: { x: number; z: number; seed: number; lights: boolean }) {
  const glowRef = useRef<THREE.Mesh>(null);
  const flameOuterRef = useRef<THREE.Mesh>(null);
  const flameInnerRef = useRef<THREE.Mesh>(null);
  const smoke1Ref = useRef<THREE.Mesh>(null);
  const smoke2Ref = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + seed * 1.7;
    const flicker = 0.85 + Math.sin(t * 11) * 0.15 + Math.cos(t * 17) * 0.08;

    if (flameOuterRef.current) {
      flameOuterRef.current.scale.set(0.95, flicker * 1.15, 0.95);
      flameOuterRef.current.rotation.y = t * 1.4;
    }
    if (flameInnerRef.current) {
      flameInnerRef.current.scale.set(0.7, flicker * 1.05, 0.7);
      flameInnerRef.current.rotation.y = -t * 2.1;
    }
    if (lightRef.current) {
      lightRef.current.intensity = 1.6 * flicker;
    }
    if (glowRef.current) {
      (glowRef.current.material as THREE.MeshBasicMaterial).opacity = 0.32 * flicker;
    }

    // Fumo sobe em ciclo contínuo sem alocações
    if (smoke1Ref.current) {
      const p1 = (t * 0.45) % 1;
      smoke1Ref.current.position.set(Math.sin(t * 2) * 0.12, 0.9 + p1 * 2.4, 0);
      const s1 = 0.25 + p1 * 0.55;
      smoke1Ref.current.scale.setScalar(s1);
    }
    if (smoke2Ref.current) {
      const p2 = (t * 0.45 + 0.5) % 1;
      smoke2Ref.current.position.set(Math.cos(t * 1.8) * 0.15, 0.9 + p2 * 2.4, 0.05);
      const s2 = 0.25 + p2 * 0.55;
      smoke2Ref.current.scale.setScalar(s2);
    }
  });

  return (
    <group position={[x, 0, z]}>
      {/* Pneu de baixo */}
      <mesh position={[0, 0.18, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.42, 0.16, 7, 12]} />
        <meshLambertMaterial color="#18181b" />
      </mesh>
      {/* Pneu de cima inclinado */}
      <mesh position={[0.05, 0.42, -0.04]} rotation={[Math.PI / 2 + 0.18, 0.15, 0]}>
        <torusGeometry args={[0.4, 0.15, 7, 12]} />
        <meshLambertMaterial color="#27272a" />
      </mesh>
      {/* Brasas no centro */}
      <mesh position={[0, 0.22, 0]}>
        <cylinderGeometry args={[0.28, 0.32, 0.16, 8]} />
        <meshBasicMaterial color="#ea580c" />
      </mesh>
      {/* Chama exterior laranja */}
      <mesh ref={flameOuterRef} position={[0, 0.68, 0]}>
        <coneGeometry args={[0.32, 0.85, 6]} />
        <meshBasicMaterial color="#f97316" />
      </mesh>
      {/* Chama interior amarela */}
      <mesh ref={flameInnerRef} position={[0, 0.58, 0]}>
        <coneGeometry args={[0.2, 0.6, 5]} />
        <meshBasicMaterial color="#facc15" />
      </mesh>
      {/* Luz local quente. Uma luz pontual pesa em todos os píxeis iluminados do ecrã: só em gráficos altos num
          computador; no telemóvel e em gráficos baixos, um brilho pintado no chão (quase de graça) */}
      {lights ? (
        <pointLight ref={lightRef} position={[0, 0.9, 0]} color="#fb923c" distance={7} intensity={1.6} />
      ) : (
        <mesh ref={glowRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <circleGeometry args={[2.6, 20]} />
          <meshBasicMaterial color="#fb923c" transparent opacity={0.3} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      )}
      {/* Fumo escuro low-poly */}
      <mesh ref={smoke1Ref} position={[0, 1.2, 0]}>
        <dodecahedronGeometry args={[0.38, 0]} />
        <meshLambertMaterial color="#3f3f46" transparent opacity={0.55} depthWrite={false} />
      </mesh>
      <mesh ref={smoke2Ref} position={[0, 2.0, 0]}>
        <dodecahedronGeometry args={[0.42, 0]} />
        <meshLambertMaterial color="#27272a" transparent opacity={0.4} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function BurningTires({ lights = true }: { lights?: boolean }) {
  return (
    <group>
      {TIRE_POSITIONS.map(([x, z], i) => (
        <BurningTireStack key={i} x={x} z={z} seed={i} lights={lights} />
      ))}
    </group>
  );
}
