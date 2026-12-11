"use client";

import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { PLAYER_SPEED, type Anim, type Team, type WeaponKind } from "@maka/shared";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { TEAM_META } from "@/lib/playerSession";
import { Avatar, type AvatarLook, type AvatarState } from "@/components/game/avatar/Avatar";

/** Aparência estável a partir do nome: homem ou mulher, cor das calças e dos sapatos. */
function lookFor(name: string, shirt: string): AvatarLook {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pants = ["#1f2937", "#25456b", "#3b3b3b", "#5a4a3a"][h % 4]!;
  const shoes = ["#e5e7eb", "#111111", "#d62828", "#f2c200"][(h >> 3) % 4]!;
  return { sex: h % 3 === 0 ? "female" : "male", shirt, pants, shoes, hair: "#141010" };
}

export interface CharacterVisualState {
  id: string;
  name: string;
  team: Team;
  x: number;
  z: number;
  dir: number;
  anim: Anim;
  weapon?: WeaponKind | "" | null;
  /** muda a cada nova acção vinda do servidor, para recomeçar a animação do golpe */
  actionId?: number;
  isLocal?: boolean;
}

interface PlayerCharacterProps {
  stateRef: React.RefObject<CharacterVisualState | null>;
  initialState: CharacterVisualState;
  weapon?: WeaponKind | "" | null;
}

/**
 * Personagem low-poly estilo Quaternius com animações idle, walk e punch,
 * e cor da roupa definida pela equipa.
 */
export function PlayerCharacter({
  stateRef,
  initialState,
  weapon,
}: PlayerCharacterProps) {
  const rootRef = useRef<THREE.Group>(null);
  const avatarYawRef = useRef<THREE.Group>(null);
  const avatarState = useRef<AvatarState>({ anim: initialState.anim, actionId: 0, speed: PLAYER_SPEED });
  const bodyGroupRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);

  const animTime = useRef(0);
  const starsRef = useRef<THREE.Group>(null);
  /** progresso 0..1 da acção actual (golpe, agarrar), recomeça quando actionId ou anim mudam */
  const actionT = useRef(1);
  const lastAction = useRef<string>("");
  const teamColors = TEAM_META[initialState.team] ?? TEAM_META.blue;
  const look = useMemo(
    () => lookFor(initialState.name, teamColors.primaryColor),
    [initialState.name, teamColors.primaryColor],
  );

  useFrame((_, delta) => {
    const s = stateRef.current;
    const root = rootRef.current;
    if (!s || !root) return;

    // Suavização 60fps da posição para eliminar micro-travamentos entre ticks de 20Hz
    const posLerp = Math.min(1, delta * 24);
    const dx = root.position.x - s.x;
    const dz = root.position.z - s.z;
    if (dx * dx + dz * dz > 9) {
      root.position.set(s.x, 0, s.z);
    } else {
      root.position.x = THREE.MathUtils.lerp(root.position.x, s.x, posLerp);
      root.position.z = THREE.MathUtils.lerp(root.position.z, s.z, posLerp);
    }
    avatarState.current.anim = s.anim;
    avatarState.current.actionId = s.actionId;
    avatarState.current.id = s.id;
    // KO (no chão depois de perder uma vida, ou projectado): estrelas a rodar por cima
    const stars = starsRef.current;
    if (stars) {
      stars.visible = s.anim === "down";
      if (stars.visible) stars.rotation.y += delta * 4;
    }
    const yaw = avatarYawRef.current;
    if (yaw) {
      let d = s.dir - yaw.rotation.y;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      yaw.rotation.y += d * Math.min(1, delta * 14);
    }
    if (bodyGroupRef.current) {
      let diff = s.dir - bodyGroupRef.current.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      bodyGroupRef.current.rotation.y += diff * Math.min(1, delta * 14);
    }

    animTime.current += delta;

    // durações aproximadas das animações (as do servidor estão em ATTACKS e GRAB do @maka/shared)
    const ACTION_SECONDS: Partial<Record<Anim, number>> = {
      punch_l: 0.26,
      punch_r: 0.26,
      hook: 0.42,
      kick: 0.52,
      grab: 0.7,
    };
    const key = `${s.anim}:${s.actionId ?? 0}`;
    if (key !== lastAction.current) {
      lastAction.current = key;
      actionT.current = 0;
    }
    const dur = ACTION_SECONDS[s.anim];
    actionT.current = dur ? Math.min(1, actionT.current + delta / dur) : 1;
    const strike = dur ? Math.sin(actionT.current * Math.PI) : 0; // 0 → 1 → 0

    const t = animTime.current;
    const isWalking = s.anim === "walk";
    const walkFreq = 11;
    const swing = isWalking ? Math.sin(t * walkFreq) * 0.75 : 0;
    const idleBob = Math.sin(t * 2.5) * 0.025;
    const body = bodyGroupRef.current;

    if (body) {
      const lying = s.anim === "down" || s.anim === "out";
      // no chão: deitado de costas; atordoado: inclina para trás
      const targetTilt = lying ? -Math.PI / 2 : s.anim === "hit" ? -0.35 : s.anim === "hook" ? 0.15 * strike : 0;
      body.rotation.x += (targetTilt - body.rotation.x) * Math.min(1, delta * 12);
      body.rotation.z = s.anim === "hook" ? -0.35 * strike : 0;
      body.position.y = lying ? 0.25 : isWalking ? Math.abs(Math.sin(t * walkFreq)) * 0.07 : idleBob;
    }

    const legL = leftLegRef.current;
    const legR = rightLegRef.current;
    if (legL) legL.rotation.x = swing;
    if (legR) legR.rotation.x = s.anim === "kick" ? -Math.PI * 0.5 * strike : -swing;

    const armL = leftArmRef.current;
    const armR = rightArmRef.current;
    if (armL && armR) {
      // por omissão: balançar ao andar
      let lx = -swing * 0.8;
      let rx = swing * 0.8;
      let lz = 0;
      let rz = 0;
      switch (s.anim) {
        case "punch_l":
          lx = -Math.PI * 0.55 * strike;
          lz = 0.25 * strike;
          break;
        case "punch_r":
          rx = -Math.PI * 0.55 * strike;
          rz = 0.25 * strike;
          break;
        case "hook":
          rx = -Math.PI * 0.45 * strike;
          rz = 0.35 * strike;
          break;
        case "grab":
          lx = rx = -Math.PI * 0.5 * Math.min(1, actionT.current * 3);
          lz = rz = 0.2;
          break;
        case "block":
          lx = rx = -Math.PI * 0.75;
          break;
        case "hit":
          lx = rx = 0.4;
          break;
      }
      armL.rotation.x = lx;
      armL.position.z = lz;
      armR.rotation.x = rx;
      armR.position.z = rz;
    }
  });

  return (
    <group ref={rootRef} position={[initialState.x, 0, initialState.z]}>
      {/* Indicador no chão para o jogador local */}
      {/* desenhado por cima de tudo: vê-se através das paredes e dos toldos */}
      {initialState.isLocal && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} renderOrder={20}>
          <ringGeometry args={[0.42, 0.56, 20]} />
          <meshBasicMaterial color="#FFD100" depthTest={false} transparent opacity={0.9} />
        </mesh>
      )}

      {/* estrelas do KO */}
      <group ref={starsRef} position={[0, 0.75, 0]} visible={false}>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} position={[Math.cos((i / 5) * Math.PI * 2) * 0.45, 0, Math.sin((i / 5) * Math.PI * 2) * 0.45]}>
            <octahedronGeometry args={[0.09, 0]} />
            <meshBasicMaterial color="#FFD100" />
          </mesh>
        ))}
      </group>

      {/* Nome por cima da cabeça */}
      <Billboard position={[0, 2.25, 0]}>
        <Text
          fontSize={0.28}
          color={initialState.isLocal ? "#FFD100" : "#F8FAFC"}
          outlineWidth={0.04}
          outlineColor="#071933"
          anchorX="center"
          anchorY="middle"
        >
          {initialState.name}
        </Text>
      </Billboard>

      {/* Boneco 3D (Quaternius); enquanto carrega, o boneco de caixas */}
      <Suspense
        fallback={
          <>
      {/* Corpo articulado */}
      <group ref={bodyGroupRef} rotation={[0, initialState.dir, 0]}>
        {/* Cabeça */}
        <mesh position={[0, 1.52, 0]}>
          <boxGeometry args={[0.42, 0.42, 0.42]} />
          <meshLambertMaterial color="#8D5524" />
        </mesh>

        {/* Tronco (cor da equipa) */}
        <mesh position={[0, 1.0, 0]}>
          <boxGeometry args={[0.52, 0.62, 0.3]} />
          <meshLambertMaterial color={teamColors.primaryColor} />
        </mesh>

        {/* Faixa secundária da equipa no peito */}
        <mesh position={[0, 1.04, 0.155]}>
          <boxGeometry args={[0.48, 0.14, 0.02]} />
          <meshLambertMaterial color={teamColors.secondaryColor} />
        </mesh>

        {/* Braço Esquerdo */}
        <group ref={leftArmRef} position={[-0.36, 1.22, 0]}>
          <mesh position={[0, -0.22, 0]}>
            <boxGeometry args={[0.18, 0.52, 0.18]} />
            <meshLambertMaterial color={teamColors.primaryColor} />
          </mesh>
          <mesh position={[0, -0.5, 0]}>
            <boxGeometry args={[0.16, 0.14, 0.16]} />
            <meshLambertMaterial color="#8D5524" />
          </mesh>
        </group>

        {/* Braço Direito (Soco) */}
        <group ref={rightArmRef} position={[0.36, 1.22, 0]}>
          <mesh position={[0, -0.22, 0]}>
            <boxGeometry args={[0.18, 0.52, 0.18]} />
            <meshLambertMaterial color={teamColors.primaryColor} />
          </mesh>
          <mesh position={[0, -0.5, 0]}>
            <boxGeometry args={[0.18, 0.16, 0.18]} />
            <meshLambertMaterial color="#8D5524" />
          </mesh>
        </group>

        {/* Perna Esquerda */}
        <group ref={leftLegRef} position={[-0.14, 0.68, 0]}>
          <mesh position={[0, -0.34, 0]}>
            <boxGeometry args={[0.2, 0.68, 0.22]} />
            <meshLambertMaterial color="#1E293B" />
          </mesh>
        </group>

        {/* Perna Direita */}
        <group ref={rightLegRef} position={[0.14, 0.68, 0]}>
          <mesh position={[0, -0.34, 0]}>
            <boxGeometry args={[0.2, 0.68, 0.22]} />
            <meshLambertMaterial color="#1E293B" />
          </mesh>
        </group>
      </group>
          </>
        }
      >
        <group ref={avatarYawRef} rotation={[0, initialState.dir, 0]}>
          <Avatar look={look} stateRef={avatarState} weapon={(weapon ?? initialState.weapon) || null} />
        </group>
      </Suspense>
    </group>
  );
}
