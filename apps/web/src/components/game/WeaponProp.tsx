"use client";

import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import type { WeaponDrop, WeaponKind } from "@maka/shared";
import { useRef } from "react";
import * as THREE from "three";

export function WeaponMesh({ kind }: { kind: WeaponKind }) {
  switch (kind) {
    case "catana":
      return (
        <group>
          {/* Cabo de madeira */}
          <mesh position={[0, 0.08, 0]}>
            <cylinderGeometry args={[0.032, 0.036, 0.18, 6]} />
            <meshLambertMaterial color="#78350F" />
          </mesh>
          {/* Guarda */}
          <mesh position={[0, 0.17, 0]}>
            <boxGeometry args={[0.1, 0.03, 0.04]} />
            <meshLambertMaterial color="#334155" />
          </mesh>
          {/* Lâmina metálica */}
          <mesh position={[0, 0.44, 0.01]}>
            <boxGeometry args={[0.025, 0.52, 0.075]} />
            <meshLambertMaterial color="#E2E8F0" />
          </mesh>
        </group>
      );

    case "garrafa":
      return (
        <group>
          {/* Corpo da garrafa de vidro verde */}
          <mesh position={[0, 0.12, 0]}>
            <cylinderGeometry args={[0.055, 0.055, 0.2, 8]} />
            <meshLambertMaterial color="#16A34A" transparent opacity={0.85} />
          </mesh>
          {/* Gargalo */}
          <mesh position={[0, 0.26, 0]}>
            <cylinderGeometry args={[0.024, 0.045, 0.1, 8]} />
            <meshLambertMaterial color="#15803D" transparent opacity={0.9} />
          </mesh>
        </group>
      );

    case "pau":
    default:
      return (
        <group>
          <mesh position={[0, 0.34, 0]}>
            <cylinderGeometry args={[0.042, 0.032, 0.72, 7]} />
            <meshLambertMaterial color="#92400E" />
          </mesh>
        </group>
      );
  }
}

const PICKUP_COLOR: Record<WeaponKind, string> = {
  catana: "#E2E8F0",
  garrafa: "#22C55E",
  pau: "#F59E0B",
};

function PickupItem({
  drop,
  highlighted,
}: {
  drop: WeaponDrop;
  highlighted: boolean;
}) {
  const spinRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!spinRef.current) return;
    const t = clock.getElapsedTime();
    spinRef.current.rotation.y = t * 1.8;
    // a flutuar à altura da cintura, para se ver bem de cima
    spinRef.current.position.y = 0.75 + Math.sin(t * 3) * 0.12;
  });

  return (
    <group position={[drop.x, 0, drop.z]}>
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
          <Text fontSize={0.3} fontWeight={800} color="#FFD100" outlineWidth={0.04} outlineColor="#071933" renderOrder={25}>
            {`E — apanhar ${drop.kind}`}
          </Text>
        </Billboard>
      )}
    </group>
  );
}

export function WeaponPickups({
  drops,
  nearId,
}: {
  drops: readonly WeaponDrop[];
  nearId: string | null;
}) {
  return (
    <group>
      {drops.map((d) => (
        <PickupItem key={d.id} drop={d} highlighted={d.id === nearId} />
      ))}
    </group>
  );
}
