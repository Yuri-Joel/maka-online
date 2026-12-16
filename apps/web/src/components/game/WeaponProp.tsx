"use client";

import { Billboard, Text, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { FIREARM_DROP_IDS, ITEMS, MAPS, type WeaponDrop, type WeaponKind } from "@maka/shared";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { enhanceKenneyMaterial } from "@/components/game/kenney/KenneyAssets";

useGLTF.preload("/models/kenney/weapons/blaster-a.glb");
useGLTF.preload("/models/kenney/weapons/blaster-e.glb");
useGLTF.preload("/models/kenney/props/bottle.glb");
useGLTF.preload("/models/kenney/props/resource-stone.glb");

function KenneyPropMesh({
  url,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  tint,
  roughness = 0.65,
  metalness = 0.2,
}: {
  url: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  tint?: string;
  roughness?: number;
  metalness?: number;
}) {
  const { scene } = useGLTF(url);
  const { model, mats } = useMemo(() => {
    const c = scene.clone(true);
    const created: THREE.Material[] = [];
    c.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.material) return;
      const src = Array.isArray(m.material) ? m.material[0]! : (m.material as THREE.Material);
      const next = enhanceKenneyMaterial(src, { tint, roughness, metalness });
      m.material = next;
      created.push(next);
    });
    return { model: c, mats: created };
  }, [scene, tint, roughness, metalness]);

  useEffect(
    () => () => {
      for (const m of mats) m.dispose();
    },
    [mats],
  );

  return <primitive object={model} position={position} rotation={rotation} scale={scale} />;
}

export function WeaponMesh({ kind, riot = false }: { kind: WeaponKind; riot?: boolean }) {
  if (riot && kind === "tabua") return <RiotShield />;
  switch (kind) {
    case "catana":
      return (
        <group>
          <mesh position={[0, 0.08, 0]}>
            <cylinderGeometry args={[0.032, 0.036, 0.18, 6]} />
            <meshStandardMaterial color="#5c3018" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.17, 0]}>
            <boxGeometry args={[0.1, 0.03, 0.04]} />
            <meshStandardMaterial color="#2c3540" roughness={0.45} metalness={0.65} />
          </mesh>
          <mesh position={[0, 0.44, 0.01]}>
            <boxGeometry args={[0.024, 0.52, 0.075]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.82} />
          </mesh>
        </group>
      );

    case "garrafa":
      return (
        <Suspense
          fallback={
            <group>
              <mesh position={[0, 0.12, 0]}>
                <cylinderGeometry args={[0.055, 0.055, 0.2, 8]} />
                <meshStandardMaterial color="#1f6b3a" roughness={0.2} transparent opacity={0.85} />
              </mesh>
              <mesh position={[0, 0.26, 0]}>
                <cylinderGeometry args={[0.024, 0.045, 0.1, 8]} />
                <meshStandardMaterial color="#17542d" roughness={0.2} transparent opacity={0.9} />
              </mesh>
            </group>
          }
        >
          <KenneyPropMesh
            url="/models/kenney/props/bottle.glb"
            position={[0, 0.02, 0]}
            scale={2.1}
            tint="#4f8f5e"
            roughness={0.22}
            metalness={0.08}
          />
        </Suspense>
      );

    case "faca":
      return (
        <group>
          <mesh position={[0, 0.05, 0]}>
            <boxGeometry args={[0.035, 0.11, 0.03]} />
            <meshStandardMaterial color="#1c1f24" roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.19, 0]}>
            <boxGeometry args={[0.012, 0.18, 0.045]} />
            <meshStandardMaterial color="#d4dce3" roughness={0.25} metalness={0.85} />
          </mesh>
        </group>
      );

    case "pistola":
      return (
        <Suspense
          fallback={
            <group>
              <mesh position={[0, 0.06, 0]}>
                <boxGeometry args={[0.04, 0.12, 0.05]} />
                <meshStandardMaterial color="#23272e" roughness={0.55} metalness={0.45} />
              </mesh>
              <mesh position={[0, 0.16, -0.03]}>
                <boxGeometry args={[0.045, 0.2, 0.06]} />
                <meshStandardMaterial color="#343b45" roughness={0.42} metalness={0.65} />
              </mesh>
            </group>
          }
        >
          <KenneyPropMesh
            url="/models/kenney/weapons/blaster-a.glb"
            position={[0, 0.14, -0.02]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={0.44}
            tint="#4b525c"
            roughness={0.45}
            metalness={0.55}
          />
        </Suspense>
      );

    case "ak":
      return (
        <Suspense
          fallback={
            <group>
              <mesh position={[0, -0.05, 0]}>
                <boxGeometry args={[0.05, 0.22, 0.08]} />
                <meshStandardMaterial color="#6b3e1b" roughness={0.8} />
              </mesh>
              <mesh position={[0, 0.16, 0]}>
                <boxGeometry args={[0.05, 0.24, 0.07]} />
                <meshStandardMaterial color="#22262c" roughness={0.48} metalness={0.6} />
              </mesh>
              <mesh position={[0, 0.42, 0]}>
                <cylinderGeometry args={[0.014, 0.014, 0.3, 6]} />
                <meshStandardMaterial color="#181b20" roughness={0.4} metalness={0.75} />
              </mesh>
            </group>
          }
        >
          <KenneyPropMesh
            url="/models/kenney/weapons/blaster-e.glb"
            position={[0, 0.04, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={0.52}
            tint="#5b4f45"
            roughness={0.52}
            metalness={0.45}
          />
        </Suspense>
      );

    case "pedra":
      return (
        <Suspense
          fallback={
            <mesh position={[0, 0.07, 0]} scale={[1, 0.75, 0.9]}>
              <dodecahedronGeometry args={[0.085, 0]} />
              <meshStandardMaterial color="#837f78" roughness={0.95} />
            </mesh>
          }
        >
          <KenneyPropMesh
            url="/models/kenney/props/resource-stone.glb"
            position={[0, 0.03, 0]}
            scale={1.3}
            tint="#9b968c"
            roughness={0.92}
            metalness={0.02}
          />
        </Suspense>
      );

    case "tabua":
      return (
        <group>
          <mesh position={[0, 0.36, 0]}>
            <boxGeometry args={[0.2, 0.72, 0.035]} />
            <meshStandardMaterial color="#9e7142" roughness={0.88} />
          </mesh>
          <mesh position={[0.05, 0.55, 0.02]}>
            <boxGeometry args={[0.012, 0.012, 0.03]} />
            <meshStandardMaterial color="#475569" roughness={0.4} metalness={0.7} />
          </mesh>
        </group>
      );

    case "bidao":
      return (
        <group>
          <mesh position={[0, 0.17, 0]}>
            <boxGeometry args={[0.22, 0.3, 0.14]} />
            <meshStandardMaterial color="#d8a820" roughness={0.48} metalness={0.05} />
          </mesh>
          <mesh position={[0.03, 0.35, 0]}>
            <boxGeometry args={[0.1, 0.05, 0.04]} />
            <meshStandardMaterial color="#bf9218" roughness={0.5} />
          </mesh>
          <mesh position={[-0.07, 0.34, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 0.04, 6]} />
            <meshStandardMaterial color="#1c4a82" roughness={0.5} />
          </mesh>
        </group>
      );

    case "remo":
      return (
        <group>
          <mesh position={[0, 0.3, 0]}>
            <cylinderGeometry args={[0.03, 0.03, 0.75, 6]} />
            <meshStandardMaterial color="#7d4f20" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.78, 0]}>
            <boxGeometry args={[0.17, 0.3, 0.035]} />
            <meshStandardMaterial color="#1c74a3" roughness={0.6} />
          </mesh>
        </group>
      );

    case "bloco":
      return (
        <group position={[0, 0.12, 0]}>
          <mesh>
            <boxGeometry args={[0.34, 0.17, 0.17]} />
            <meshStandardMaterial color="#87847c" roughness={0.96} />
          </mesh>
          <mesh position={[0, 0.087, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.28, 0.1]} />
            <meshBasicMaterial color="#45433e" />
          </mesh>
        </group>
      );

    case "pau":
    default:
      return (
        <group>
          <mesh position={[0, 0.34, 0]}>
            <cylinderGeometry args={[0.042, 0.032, 0.72, 7]} />
            <meshStandardMaterial color="#6e3c1b" roughness={0.9} />
          </mesh>
        </group>
      );
  }
}

/** Escudo anti-motim (só a polícia): policarbonato azulado, aro escuro e faixa "POLÍCIA". */
function RiotShield() {
  return (
    <group>
      <mesh position={[0, 0.42, 0]}>
        <boxGeometry args={[0.5, 0.86, 0.025]} />
        <meshStandardMaterial color="#8bb8eb" roughness={0.2} transparent opacity={0.48} depthWrite={false} />
      </mesh>
      {[
        [0, 0.85, 0.5, 0.04],
        [0, -0.01, 0.5, 0.04],
        [-0.25, 0.42, 0.04, 0.86],
        [0.25, 0.42, 0.04, 0.86],
      ].map(([x, y, w, h], i) => (
        <mesh key={i} position={[x!, y!, 0]}>
          <boxGeometry args={[w!, h!, 0.035]} />
          <meshStandardMaterial color="#111827" roughness={0.65} />
        </mesh>
      ))}
      {[1, -1].map((side) => (
        <group key={side} position={[0, 0.6, 0.02 * side]} rotation={[0, side > 0 ? 0 : Math.PI, 0]}>
          <mesh>
            <planeGeometry args={[0.46, 0.11]} />
            <meshBasicMaterial color="#16326e" />
          </mesh>
          <Text position={[0, 0, 0.002]} fontSize={0.07} fontWeight={800} color="#ffffff" anchorX="center" anchorY="middle">
            POLÍCIA
          </Text>
        </group>
      ))}
    </group>
  );
}

const PICKUP_COLOR: Record<WeaponKind, string> = {
  pistola: "#d95b54",
  ak: "#d95b54",
  catana: "#cbd5e1",
  garrafa: "#2f854d",
  pau: "#c98524",
  pedra: "#8f8b84",
  faca: "#e2e8f0",
  tabua: "#b3834b",
  bidao: "#d4a822",
  remo: "#1c74a3",
  bloco: "#8f8b84",
};

const PARKED_VAN = MAPS.bairro.obstacles.find((o) => o.id === "parked-candongueiro");

function PickupItem({
  drop,
  highlighted,
  waiting = false,
}: {
  drop: WeaponDrop;
  highlighted: boolean;
  waiting?: boolean;
}) {
  const spinRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!spinRef.current) return;
    const t = clock.getElapsedTime();
    spinRef.current.rotation.y = t * 1.8;
    spinRef.current.position.y = 0.75 + Math.sin(t * 3) * 0.12;
  });

  const onVan =
    drop.id === FIREARM_DROP_IDS.pistola && !!PARKED_VAN && Math.hypot(drop.x - PARKED_VAN.x, drop.z - PARKED_VAN.z) < 0.5;
  const lift = onVan ? 1.55 : 0;
  return (
    <group position={[drop.x, lift, drop.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.38, highlighted ? 0.58 : 0.48, 18]} />
        <meshBasicMaterial
          color={highlighted ? "#FFD100" : PICKUP_COLOR[drop.kind]}
          transparent
          opacity={highlighted ? 0.95 : 0.55}
        />
      </mesh>
      <group ref={spinRef} rotation={[0.35, 0, 0.25]} scale={1.8}>
        <WeaponMesh kind={drop.kind} />
      </group>
      {highlighted && (
        <Billboard position={[0, 1.75, 0]}>
          <Text
            fontSize={waiting ? 0.26 : 0.3}
            fontWeight={800}
            color={waiting ? "#fde68a" : "#FFD100"}
            outlineWidth={0.04}
            outlineColor="#071933"
            renderOrder={25}
          >
            {waiting
              ? `Aguarda início (${ITEMS[drop.kind].label.toLowerCase()})`
              : `E — apanhar ${ITEMS[drop.kind].label.toLowerCase()}`}
          </Text>
        </Billboard>
      )}
    </group>
  );
}

export function WeaponPickups({
  drops,
  nearId,
  waiting = false,
}: {
  drops: readonly WeaponDrop[];
  nearId: string | null;
  waiting?: boolean;
}) {
  return (
    <group>
      {drops.map((d) => (
        <PickupItem key={d.id} drop={d} highlighted={d.id === nearId} waiting={waiting} />
      ))}
    </group>
  );
}
