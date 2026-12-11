"use client";

/**
 * Figurantes e a zungueira, com os bonecos do Quaternius (ver avatar/Avatar.tsx).
 * A posição e o estado (andar, parado, a fugir) vêm do servidor; aqui só se desenha.
 */
import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { PEDESTRIAN_RUN_SPEED, PEDESTRIAN_SPEED, ZUNGUEIRA_SPEED, type NpcState } from "@maka/shared";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { Avatar, type AvatarLook, type AvatarState } from "@/components/game/avatar/Avatar";
import type { EntityStore } from "@/lib/entityStore";

const SHIRTS = ["#e8e8e8", "#d62828", "#1d6fd1", "#2a9d4b", "#f2c200", "#3a3a3a", "#e8701a", "#7a3e9d", "#0e9aa7", "#c2185b"];
const PANTS = ["#2d3748", "#1f2937", "#5a4a3a", "#3b4a6b", "#6b6b6b", "#2b2b2b"];
/** panos (capulanas) e lenços */
const PANOS = ["#e8701a", "#c2185b", "#2a9d4b", "#7a3e9d", "#0e9aa7", "#f2c200"];
const SHOES = ["#111111", "#e5e7eb", "#6b4423", "#1d6fd1"];

function pick<T>(list: T[], n: number): T {
  return list[Math.abs(n) % list.length]!;
}

function pedestrianLook(variant: number): AvatarLook {
  const woman = variant % 2 === 1;
  return {
    sex: woman ? "female" : "male",
    shirt: pick(SHIRTS, variant * 7 + 2),
    pants: woman ? pick(PANOS, variant) : pick(PANTS, variant * 5),
    shoes: pick(SHOES, variant * 3),
    hair: woman ? pick(PANOS, variant + 2) : "#141010",
  };
}

const ZUNGUEIRA_LOOK: AvatarLook = { sex: "female", shirt: "#f2c200", pants: "#e8701a", shoes: "#6b4423", hair: "#d62828" };

export function Npcs({
  ids,
  store,
  nearZungueiraId,
}: {
  ids: string[];
  store: EntityStore<NpcState>;
  nearZungueiraId: string | null;
}) {
  return (
    <>
      {ids.map((id) => {
        const d = store.data(id);
        if (!d) return null;
        return <Npc key={id} id={id} store={store} kind={d.kind} variant={d.variant} near={nearZungueiraId === id} />;
      })}
    </>
  );
}

function Npc({
  id,
  store,
  kind,
  variant,
  near,
}: {
  id: string;
  store: EntityStore<NpcState>;
  kind: NpcState["kind"];
  variant: number;
  near: boolean;
}) {
  const root = useRef<THREE.Group>(null);
  const yaw = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const label = useRef<THREE.Group>(null);
  const basin = useRef<THREE.Group>(null);
  const state = useRef<AvatarState>({ anim: "walk", speed: PEDESTRIAN_SPEED });
  const zung = kind === "zungueira";
  const look = useMemo(() => (zung ? ZUNGUEIRA_LOOK : pedestrianLook(variant)), [zung, variant]);
  // parados: uns conversam, outros esperam
  const talker = variant % 3 === 0;

  useFrame(({ clock }, delta) => {
    const s = store.sample(id);
    const d = store.data(id);
    if (!s || !d || !root.current || !yaw.current) return;
    root.current.position.set(s.x, 0, s.z);
    let diff = s.dir - yaw.current.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    yaw.current.rotation.y += diff * Math.min(1, delta * 8);

    const st = state.current;
    st.anim = d.anim === "run" ? "run" : d.anim === "walk" ? "stroll" : talker ? "talk" : "idle";
    st.speed = zung
      ? d.anim === "run"
        ? ZUNGUEIRA_SPEED * 2.3
        : ZUNGUEIRA_SPEED
      : d.anim === "run"
        ? PEDESTRIAN_RUN_SPEED
        : PEDESTRIAN_SPEED;

    if (ring.current) {
      const k = 1 + Math.sin(clock.elapsedTime * 4) * 0.06;
      ring.current.scale.set(k, k, k);
    }
    if (label.current) label.current.visible = d.stock > 0;
  });

  return (
    <group ref={root}>
      {zung && (
        <>
          {/* anel no chão: amarelo quando estás perto o suficiente para comprar */}
          <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]}>
            <ringGeometry args={[0.55, 0.7, 24]} />
            <meshBasicMaterial color={near ? "#ffd100" : "#38bdf8"} transparent opacity={near ? 0.9 : 0.55} />
          </mesh>
          <group ref={label}>
            <Billboard position={[0, 2.75, 0]}>
              <Text fontSize={0.32} color="#ffffff" outlineWidth={0.04} outlineColor="#0c4a6e" anchorX="center">
                {near ? "Compra água (E)" : "ÁGUA"}
              </Text>
            </Billboard>
          </group>
        </>
      )}
      <group ref={yaw}>
        <Suspense
          fallback={
            <mesh position={[0, 0.9, 0]}>
              <capsuleGeometry args={[0.22, 1.2, 4, 8]} />
              <meshLambertMaterial color={look.shirt} />
            </mesh>
          }
        >
          <Avatar
            look={look}
            stateRef={state}
            onHead={
              zung
                ? (p) => {
                    // a bacia acompanha a cabeça (mas fica sempre direita)
                    basin.current?.position.set(p.x, p.y + 0.22, p.z);
                  }
                : undefined
            }
          />
        </Suspense>
        {zung && <Basin groupRef={basin} />}
      </group>
    </group>
  );
}

/** Bacia de alumínio com garrafas de água, à cabeça da zungueira. */
function Basin({ groupRef }: { groupRef: React.RefObject<THREE.Group | null> }) {
  return (
    <group ref={groupRef} position={[0, 1.95, 0]}>
      <mesh>
        <cylinderGeometry args={[0.36, 0.28, 0.14, 14]} />
        <meshStandardMaterial color="#c9ced4" metalness={0.6} roughness={0.35} />
      </mesh>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.sin(a) * 0.2, 0.17, Math.cos(a) * 0.2]}>
            <cylinderGeometry args={[0.04, 0.04, 0.26, 8]} />
            <meshStandardMaterial color="#8fd3f7" transparent opacity={0.8} roughness={0.1} />
          </mesh>
        );
      })}
    </group>
  );
}
