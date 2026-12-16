"use client";

/**
 * Figurantes e a zungueira, com os bonecos do Quaternius (ver avatar/Avatar.tsx).
 * A posição e o estado (andar, parado, a fugir) vêm do servidor; aqui só se desenha.
 */
import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import type { HatKind, NpcState } from "@maka/shared";
import { PEDESTRIAN_RUN_SPEED, PEDESTRIAN_SPEED, ZUNGUEIRA_SPEED } from "@maka/shared";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { Avatar, type AvatarAnim, type AvatarLook, type AvatarState } from "@/components/game/avatar/Avatar";
import type { KenneyVariant } from "@/components/game/avatar/kenneySkin";
import type { EntityStore } from "@/lib/entityStore";

const SHIRTS = ["#e6dfd3", "#9c322c", "#24578a", "#2f6e44", "#c79a2b", "#26292e", "#bd5c26", "#5e3b73", "#1d6d73", "#94355a"];
const PANTS = ["#2a405c", "#20252b", "#59483a", "#3a4659", "#4f5256", "#46522e"];
const SKINS = ["#3b2219", "#5a3424", "#7a4a32", "#9a6545", "#b98261"];
/** panos (capulanas) e lenços em tons reais de tecido */
const PANOS = ["#bf5c26", "#9c2f53", "#2b7345", "#603c7a", "#1e747d", "#c79a2b"];
const SHOES = ["#181a1d", "#dcd7ce", "#224578", "#8f2c27"];
const HATS: ReadonlyArray<{ kind: HatKind; color: string } | null> = [
  null,
  null,
  null,
  { kind: "bone", color: "#1c222b" },
  { kind: "gorro", color: "#2d4c39" },
  { kind: "chapeu", color: "#bda066" },
  { kind: "lenco", color: "#9c2f2c" },
];
const VARIANTS: readonly KenneyVariant[] = ["small", "feminine", "medium", "large"];
const NPC_IDLE_ANIMS: readonly AvatarAnim[] = ["idle", "idle_look", "idle_arms", "talk", "talk_phone"];

function pick<T>(list: readonly T[], n: number): T {
  const idx = Math.abs(Math.trunc(Number.isFinite(n) ? n : 0)) % list.length;
  return list[idx]!;
}

function pedestrianLook(variant: number): AvatarLook {
  const modelVariant = pick(VARIANTS, variant);
  const isTeen = modelVariant === "small" || modelVariant === "medium";
  const woman = modelVariant === "feminine" || (modelVariant === "medium" && variant % 3 === 1);
  const chinelos = (isTeen && variant % 2 === 0) || (woman && variant % 4 === 1);
  const wrapWoman = woman && !isTeen && variant % 2 === 1;

  return {
    sex: woman ? "female" : "male",
    modelVariant,
    skin: pick(SKINS, variant * 3 + 1),
    shirt: pick(SHIRTS, variant * 7 + 2),
    pants: wrapWoman ? pick(PANOS, variant) : pick(PANTS, variant * 5),
    shoes: chinelos ? pick(["#224578", "#8f2c27", "#5e3e23"], variant) : pick(SHOES, variant * 3),
    footwear: chinelos ? "chinelos" : "tenis",
    hair: wrapWoman ? pick(PANOS, variant + 2) : "#141010",
    hat: wrapWoman ? null : pick(HATS, variant * 5 + 1),
    shorts: isTeen && !wrapWoman,
    camo: !wrapWoman && pick(PANTS, variant * 5) === "#46522e",
    shirtStyle: wrapWoman ? "zungueira" : isTeen ? (chinelos ? "tank" : "tee") : "street",
    hairStyle: wrapWoman ? "headwrap" : woman ? (isTeen ? "puffs" : "braids") : isTeen ? "hightop" : "fade",
  };
}

const ZUNGUEIRA_LOOK: AvatarLook = {
  sex: "female",
  modelVariant: "feminine",
  skin: "#5a3424",
  shirt: "#cc9e2b",
  pants: "#bf5c26",
  shoes: "#5e3e23",
  footwear: "chinelos",
  hair: "#9c2f2c",
  shorts: false,
  shirtStyle: "zungueira",
  hairStyle: "headwrap",
};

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
  // parados: variedade natural de poses (conversar, mexer no telefone, olhar à volta, braços cruzados)
  const idleAnim = zung ? "idle" : pick(NPC_IDLE_ANIMS, variant);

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
    st.anim = d.anim === "run" ? "run" : d.anim === "walk" ? "stroll" : idleAnim;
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
                    // a bacia acompanha o topo da cabeça (mas fica sempre direita)
                    basin.current?.position.set(p.x, p.y + 0.08, p.z);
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
