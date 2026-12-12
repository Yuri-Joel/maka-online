"use client";

import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { FIREARM_DROP_IDS, ITEMS, MAPS, type WeaponDrop, type WeaponKind } from "@maka/shared";
import { useRef } from "react";
import * as THREE from "three";

export function WeaponMesh({ kind, riot = false }: { kind: WeaponKind; riot?: boolean }) {
  // polícia: escudo anti-motim transparente, com "POLÍCIA" em branco (ocupa o lugar da tábua)
  if (riot && kind === "tabua") return <RiotShield />;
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

    case "faca":
      return (
        <group>
          {/* cabo preto e lâmina curta */}
          <mesh position={[0, 0.05, 0]}>
            <boxGeometry args={[0.035, 0.11, 0.03]} />
            <meshLambertMaterial color="#1f2937" />
          </mesh>
          <mesh position={[0, 0.19, 0]}>
            <boxGeometry args={[0.012, 0.18, 0.045]} />
            <meshLambertMaterial color="#e5e7eb" />
          </mesh>
        </group>
      );

    case "pistola":
      return (
        <group>
          {/* pistola preta: cabo para baixo, cano para a frente (+Y na mão) */}
          <mesh position={[0, 0.06, 0]}>
            <boxGeometry args={[0.04, 0.12, 0.05]} />
            <meshLambertMaterial color="#1f2937" />
          </mesh>
          <mesh position={[0, 0.16, -0.03]}>
            <boxGeometry args={[0.045, 0.2, 0.06]} />
            <meshLambertMaterial color="#334155" />
          </mesh>
        </group>
      );

    case "ak":
      return (
        <group>
          {/* AK: coronha de madeira, corpo escuro, carregador curvo e cano comprido */}
          <mesh position={[0, -0.05, 0]}>
            <boxGeometry args={[0.05, 0.22, 0.08]} />
            <meshLambertMaterial color="#7c4a1e" />
          </mesh>
          <mesh position={[0, 0.16, 0]}>
            <boxGeometry args={[0.05, 0.24, 0.07]} />
            <meshLambertMaterial color="#1f2937" />
          </mesh>
          <mesh position={[0, 0.13, 0.08]} rotation={[0.35, 0, 0]}>
            <boxGeometry args={[0.035, 0.14, 0.04]} />
            <meshLambertMaterial color="#111827" />
          </mesh>
          <mesh position={[0, 0.42, 0]}>
            <cylinderGeometry args={[0.014, 0.014, 0.3, 6]} />
            <meshLambertMaterial color="#111827" />
          </mesh>
        </group>
      );

    case "pedra":
      return (
        <mesh position={[0, 0.07, 0]} scale={[1, 0.75, 0.9]}>
          <dodecahedronGeometry args={[0.085, 0]} />
          <meshLambertMaterial color="#9ca3af" />
        </mesh>
      );

    case "tabua":
      return (
        <group>
          {/* tábua de obra, com um prego */}
          <mesh position={[0, 0.36, 0]}>
            <boxGeometry args={[0.2, 0.72, 0.035]} />
            <meshLambertMaterial color="#c08a4e" />
          </mesh>
          <mesh position={[0.05, 0.55, 0.02]}>
            <boxGeometry args={[0.012, 0.012, 0.03]} />
            <meshLambertMaterial color="#475569" />
          </mesh>
        </group>
      );

    case "bidao":
      return (
        <group>
          {/* bidão amarelo de plástico (20 L), com pega e tampa */}
          <mesh position={[0, 0.17, 0]}>
            <boxGeometry args={[0.22, 0.3, 0.14]} />
            <meshLambertMaterial color="#facc15" />
          </mesh>
          <mesh position={[0.03, 0.35, 0]}>
            <boxGeometry args={[0.1, 0.05, 0.04]} />
            <meshLambertMaterial color="#eab308" />
          </mesh>
          <mesh position={[-0.07, 0.34, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 0.04, 6]} />
            <meshLambertMaterial color="#1d4ed8" />
          </mesh>
        </group>
      );

    case "remo":
      // remo das chatas: cabo comprido e pá larga
      return (
        <group>
          <mesh position={[0, 0.3, 0]}>
            <cylinderGeometry args={[0.03, 0.03, 0.75, 6]} />
            <meshLambertMaterial color="#A16207" />
          </mesh>
          <mesh position={[0, 0.78, 0]}>
            <boxGeometry args={[0.17, 0.3, 0.035]} />
            <meshLambertMaterial color="#0EA5E9" />
          </mesh>
        </group>
      );
    case "bloco":
      // bloco de cimento com os dois furos
      return (
        <group position={[0, 0.12, 0]}>
          <mesh>
            <boxGeometry args={[0.34, 0.17, 0.17]} />
            <meshLambertMaterial color="#9CA3AF" />
          </mesh>
          <mesh position={[0, 0.087, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.28, 0.1]} />
            <meshBasicMaterial color="#4B5563" />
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

/** Escudo anti-motim (só a polícia): policarbonato azulado, aro escuro e faixa "POLÍCIA". */
function RiotShield() {
  return (
    <group>
      <mesh position={[0, 0.42, 0]}>
        <boxGeometry args={[0.5, 0.86, 0.025]} />
        <meshLambertMaterial color="#93c5fd" transparent opacity={0.45} depthWrite={false} />
      </mesh>
      {/* aro */}
      {[
        [0, 0.85, 0.5, 0.04],
        [0, -0.01, 0.5, 0.04],
        [-0.25, 0.42, 0.04, 0.86],
        [0.25, 0.42, 0.04, 0.86],
      ].map(([x, y, w, h], i) => (
        <mesh key={i} position={[x!, y!, 0]}>
          <boxGeometry args={[w!, h!, 0.035]} />
          <meshLambertMaterial color="#0f172a" />
        </mesh>
      ))}
      {/* faixa com o texto, dos dois lados */}
      {[1, -1].map((side) => (
        <group key={side} position={[0, 0.6, 0.02 * side]} rotation={[0, side > 0 ? 0 : Math.PI, 0]}>
          <mesh>
            <planeGeometry args={[0.46, 0.11]} />
            <meshBasicMaterial color="#1e3a8a" />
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
  pistola: "#F87171",
  ak: "#F87171",
  catana: "#E2E8F0",
  garrafa: "#22C55E",
  pau: "#F59E0B",
  pedra: "#9CA3AF",
  faca: "#F8FAFC",
  tabua: "#D6A15F",
  bidao: "#FACC15",
  remo: "#0EA5E9",
  bloco: "#9CA3AF",
};

/** O candongueiro parado do bairro (a pistola das partidas especiais aparece em cima dele). */
const PARKED_VAN = MAPS.bairro.obstacles.find((o) => o.id === "parked-candongueiro");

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

  // a pistola das partidas especiais está em cima do candongueiro parado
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
          <Text fontSize={0.3} fontWeight={800} color="#FFD100" outlineWidth={0.04} outlineColor="#071933" renderOrder={25}>
            {`E — apanhar ${ITEMS[drop.kind].label.toLowerCase()}`}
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
