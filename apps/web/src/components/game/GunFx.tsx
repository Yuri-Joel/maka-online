"use client";

/**
 * Efeitos dos tiros (armas de fogo): rasto amarelo da boca da arma até onde a bala parou e um clarão na boca.
 * Sem sangue: quem leva vê o "POW" (PowBursts) e o número de dano. Pool fixa, actualizada em useFrame.
 */
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { SHOT_LIFE_MS, liveShots } from "@/lib/fx";

const POOL = 10;
/** altura da arma (m) */
const Y = 1.15;

export function GunFx() {
  const tracers = useRef<Array<THREE.Mesh | null>>([]);
  const flashes = useRef<Array<THREE.Mesh | null>>([]);
  useFrame(() => {
    const now = performance.now();
    const list = liveShots(now).slice(-POOL);
    for (let i = 0; i < POOL; i++) {
      const tr = tracers.current[i];
      const fl = flashes.current[i];
      const s = list[i];
      if (!tr || !fl) continue;
      if (!s) {
        tr.visible = false;
        fl.visible = false;
        continue;
      }
      const age = (now - s.t0) / SHOT_LIFE_MS;
      const dx = s.x1 - s.x0;
      const dz = s.z1 - s.z0;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      tr.visible = true;
      tr.position.set((s.x0 + s.x1) / 2, Y, (s.z0 + s.z1) / 2);
      tr.rotation.set(0, Math.atan2(dx, dz), 0);
      tr.scale.set(1, 1, len);
      (tr.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - age);
      fl.visible = age < 0.6;
      fl.position.set(s.x0, Y, s.z0);
      fl.scale.setScalar(1 + age * 1.5);
    }
  });
  return (
    <>
      {Array.from({ length: POOL }, (_, i) => (
        <group key={i}>
          <mesh
            visible={false}
            renderOrder={19}
            ref={(el) => {
              tracers.current[i] = el;
            }}
          >
            <boxGeometry args={[0.05, 0.05, 1]} />
            <meshBasicMaterial color="#ffe066" transparent depthWrite={false} />
          </mesh>
          <mesh
            visible={false}
            renderOrder={20}
            ref={(el) => {
              flashes.current[i] = el;
            }}
          >
            <icosahedronGeometry args={[0.16, 0]} />
            <meshBasicMaterial color="#fff3b0" />
          </mesh>
        </group>
      ))}
    </>
  );
}
