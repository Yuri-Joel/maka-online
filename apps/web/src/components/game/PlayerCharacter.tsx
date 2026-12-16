"use client";

import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { PLAYER_SPEED, decodeLook, type Anim, type Team, type WeaponKind } from "@maka/shared";
import { Suspense, memo, useMemo, useRef } from "react";
import * as THREE from "three";
import { avatarLookFromConfig } from "@/lib/avatarLook";
import { sampleMoroteArc, samplePoliceDisembark } from "@/lib/fx";
import { TEAM_META } from "@/lib/playerSession";
import { Avatar, type AvatarLook, type AvatarState } from "@/components/game/avatar/Avatar";
import type { KenneyVariant } from "@/components/game/avatar/kenneySkin";

const BOT_SKINS = ["#3b2219", "#5a3424", "#7a4a32", "#9a6545", "#b98261"] as const;
const BOT_VARIANTS: readonly KenneyVariant[] = ["small", "large", "medium", "feminine"];

/**
 * Aparência escolhida pelo jogador (Player.look), com a cor da equipa no sítio que ele escolheu.
 * Sem ela (bots, polícia, versão antiga): alterna entre adolescentes e adultos a partir do nome.
 */
function lookFor(name: string, shirt: string, encoded?: string, police?: boolean, policeTier = 1): AvatarLook {
  let h = 0;
  for (const c of name || "maka") h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const safeShirt = shirt || "#0057B8";

  if (police && policeTier === 2) {
    // SIC: à paisana, casaco escuro e ganga, sem boné
    return {
      sex: "male",
      modelVariant: "large",
      shirt: "#1f2937",
      pants: "#25456b",
      shoes: "#111111",
      hair: "#141010",
      skin: BOT_SKINS[h % BOT_SKINS.length]!,
      footwear: "tenis",
      shorts: false,
      shirtStyle: "street",
      hairStyle: "fade",
    };
  }
  if (police && policeTier === 3) {
    // militares: verde tropa, calças camufladas e gorro
    return {
      sex: "male",
      modelVariant: "large",
      shirt: "#4d5d2f",
      pants: "#4d5d2f",
      shoes: "#111111",
      hair: "#141010",
      skin: BOT_SKINS[h % BOT_SKINS.length]!,
      footwear: "tenis",
      shorts: false,
      camo: true,
      shirtStyle: "tee",
      hairStyle: "fade",
      hat: { kind: "gorro", color: "#3f4a25" },
    };
  }

  if (police) {
    return {
      sex: "male",
      modelVariant: "large",
      shirt: "#14294D",
      pants: "#101D38",
      shoes: "#111111",
      hair: "#141010",
      skin: BOT_SKINS[h % BOT_SKINS.length]!,
      footwear: "tenis",
      shorts: false,
      shirtStyle: "police",
      hairStyle: "fade",
    };
  }

  const cfg = decodeLook(encoded);
  if (cfg) {
    return avatarLookFromConfig(cfg, safeShirt);
  }

  const variant = BOT_VARIANTS[h % BOT_VARIANTS.length]!;
  const isTeen = variant === "small" || variant === "medium";
  const isFemale = variant === "feminine" || (variant === "medium" && (h >>> 2) % 3 === 0);
  const pants = ["#25456b", "#1f2937", "#5a4a3a", "#4b5563"][(h >>> 1) % 4]!;
  const footwear = isTeen && (h >>> 4) % 2 === 0 ? "chinelos" : "tenis";
  const shoes =
    footwear === "chinelos"
      ? ["#1d4ed8", "#b91c1c"][(h >>> 3) % 2]!
      : ["#e5e7eb", "#111111", "#f2c200", "#d62828"][(h >>> 3) % 4]!;

  return {
    sex: isFemale ? "female" : "male",
    modelVariant: variant,
    shirt: safeShirt,
    pants,
    shoes,
    hair: "#141010",
    skin: BOT_SKINS[(h >>> 5) % BOT_SKINS.length]!,
    footwear,
    shorts: isTeen,
    shirtStyle: variant === "small" ? "tank" : isTeen ? "tee" : "street",
    hairStyle: isFemale ? (isTeen ? "puffs" : "braids") : variant === "small" ? "hightop" : "fade",
  };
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
  /** aparência em forma curta (encodeLook) */
  look?: string;
}

interface PlayerCharacterProps {
  stateRef: React.RefObject<CharacterVisualState | null>;
  initialState: CharacterVisualState;
  weapon?: WeaponKind | "" | null;
  /** objecto guardado (às costas ou à cintura, pequeno) */
  backItem?: WeaponKind | "" | null;
  /** figurante: sem nome por cima; com o papel na confusão (brigão "!" vermelho, atirador "!" laranja) */
  civilian?: { role: string } | null;
  /** telemóvel ou gráficos baixos: bonecos com material simples */
  cheap?: boolean;
  /** cor da roupa (equipa, ou a do lutador em todos contra todos); sem ela, a da equipa */
  color?: string;
  /** bots de esquadrão: o líder (o ícone por cima mostra de quem é) */
  leader?: { name: string; color: string } | null;
  /** KOs seguidos sem cair: a partir de 3 aparece a aura (laranja), a partir de 5 mais forte (vermelha) */
  streak?: number;
  /** agente da polícia: farda com "P" branco, sirene no chão */
  police?: boolean;
  /** nível do agente: 1 polícia (farda), 2 SIC (à paisana), 3 militares (verde tropa) */
  policeTier?: number;
  /** o PROCURADO (a polícia vai atrás dele) */
  wanted?: boolean;
  /** está a ser preso (algemado) */
  held?: boolean;
  /** esconde o corpo local na visão de 1ª pessoa */
  hideBody?: boolean;
  /** grupo por que joga (nome e cor), mostrado por baixo do nome */
  crew?: { name: string; color: string } | null;
}

/**
 * Só volta a desenhar (React) quando uma prop muda de valor. O GameClient desenha-se várias vezes por segundo
 * (relógio, carros, ping) e passa objectos novos a cada vez (crew, leader, civilian): sem isto, todos os bonecos
 * (até 30, com os figurantes e a polícia) e o equipamento deles eram refeitos em cada uma, o que num telemóvel
 * dava solavancos. A posição e a animação não passam por aqui: vêm do stateRef, no useFrame.
 */
function samePlayerProps(a: PlayerCharacterProps, b: PlayerCharacterProps): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof PlayerCharacterProps)[]);
  for (const k of keys) {
    const x = a[k];
    const y = b[k];
    if (x === y) continue;
    // objectos pequenos de dados (crew, leader, civilian): iguais se tiverem os mesmos valores
    if (k !== "stateRef" && k !== "initialState" && x && y && typeof x === "object" && typeof y === "object") {
      if (JSON.stringify(x) === JSON.stringify(y)) continue;
    }
    return false;
  }
  return true;
}

export const PlayerCharacter = memo(PlayerCharacterView, samePlayerProps);

/**
 * Personagem low-poly estilo Quaternius com animações idle, walk e punch,
 * e cor da roupa definida pela equipa.
 */
function PlayerCharacterView({
  stateRef,
  initialState,
  weapon,
  backItem,
  civilian = null,
  cheap = false,
  color,
  leader,
  streak = 0,
  police = false,
  policeTier = 0,
  wanted = false,
  held = false,
  hideBody = false,
  crew = null,
}: PlayerCharacterProps) {
  const rootRef = useRef<THREE.Group>(null);
  const avatarYawRef = useRef<THREE.Group>(null);
  const flipGroupRef = useRef<THREE.Group>(null);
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
  const shirt = color ?? teamColors.primaryColor;
  const look = useMemo(
    () => lookFor(initialState.name, shirt, initialState.look, police, policeTier || 1),
    [initialState.name, shirt, initialState.look, police, policeTier],
  );

  useFrame((_, delta) => {
    const s = stateRef.current;
    const root = rootRef.current;
    if (!s || !root) return;
    if (hideBody) {
      root.visible = false;
      return;
    }

    // Saída do carro-patrulha, voo parabólico do Morote Seoi Nage, ou interpolação normal 60fps
    const disembark = police && s.id ? samplePoliceDisembark(s.id) : null;
    if (disembark?.hidden) {
      root.visible = false;
      return;
    }
    root.visible = true;

    const arc = s.id ? sampleMoroteArc(s.id) : null;
    const flipGroup = flipGroupRef.current;
    if (disembark) {
      root.position.set(
        THREE.MathUtils.lerp(disembark.doorX, s.x, disembark.blend),
        disembark.hopY,
        THREE.MathUtils.lerp(disembark.doorZ, s.z, disembark.blend),
      );
      if (flipGroup) {
        flipGroup.rotation.x = THREE.MathUtils.lerp(flipGroup.rotation.x, 0, Math.min(1, delta * 18));
        flipGroup.position.y = THREE.MathUtils.lerp(flipGroup.position.y, 0, Math.min(1, delta * 18));
      }
    } else if (arc) {
      root.position.set(arc.x, arc.y, arc.z);
      if (flipGroup) {
        flipGroup.rotation.x = arc.flipX;
        flipGroup.position.y = Math.sin(arc.p * Math.PI) * 0.25;
      }
    } else {
      const posLerp = Math.min(1, delta * 24);
      const dx = root.position.x - s.x;
      const dz = root.position.z - s.z;
      if (dx * dx + dz * dz > 9) {
        root.position.set(s.x, 0, s.z);
      } else {
        root.position.x = THREE.MathUtils.lerp(root.position.x, s.x, posLerp);
        root.position.z = THREE.MathUtils.lerp(root.position.z, s.z, posLerp);
      }
      root.position.y = THREE.MathUtils.lerp(root.position.y, 0, posLerp);
      if (flipGroup) {
        flipGroup.rotation.x = THREE.MathUtils.lerp(flipGroup.rotation.x, 0, Math.min(1, delta * 18));
        flipGroup.position.y = THREE.MathUtils.lerp(flipGroup.position.y, 0, Math.min(1, delta * 18));
      }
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
    if (legR) legR.rotation.x = -swing;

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

      {/* aura da sequência de KOs (+10% de dano aos 3, +20% aos 5) */}
      {streak >= 3 && !police && <StreakAura strong={streak >= 5} />}
      {police && <SirenRing />}

      {/* estrelas do KO */}
      <group ref={starsRef} position={[0, 0.75, 0]} visible={false}>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} position={[Math.cos((i / 5) * Math.PI * 2) * 0.45, 0, Math.sin((i / 5) * Math.PI * 2) * 0.45]}>
            <octahedronGeometry args={[0.09, 0]} />
            <meshBasicMaterial color="#FFD100" />
          </mesh>
        ))}
      </group>

      {/* Nome por cima da cabeça; nos bots, também o sinal do líder (bola com a cor e o nome dele) */}
      <Billboard position={[0, 2.25, 0]}>
        {(wanted || held) && (
          <Text
            position={[0, leader ? 0.62 : 0.34, 0]}
            fontSize={0.22}
            color={held ? "#FDBA74" : "#FF4D4D"}
            outlineWidth={0.035}
            outlineColor="#071933"
            anchorX="center"
            anchorY="middle"
          >
            {held ? "ALGEMADO" : "PROCURADO"}
          </Text>
        )}
        {leader && (
          <group position={[0, 0.34, 0]}>
            <mesh position={[-0.05 - leader.name.length * 0.055, 0, 0]}>
              <circleGeometry args={[0.1, 14]} />
              <meshBasicMaterial color={leader.color} />
            </mesh>
            <Text fontSize={0.2} color="#FFD100" outlineWidth={0.03} outlineColor="#071933" anchorX="center" anchorY="middle">
              {`★ ${leader.name}`}
            </Text>
          </group>
        )}
        {civilian && (civilian.role === "brawler" || civilian.role === "thrower") && (
          <Text fontSize={0.42} fontWeight={800} color={civilian.role === "brawler" ? "#FF4D4D" : "#FB923C"} outlineWidth={0.04} outlineColor="#071933">
            !
          </Text>
        )}
        {!civilian && <Text
          fontSize={leader ? 0.22 : 0.28}
          color={initialState.isLocal ? "#FFD100" : policeTier === 3 ? "#A3E635" : policeTier === 2 ? "#FCA5A5" : "#F8FAFC"}
          outlineWidth={0.04}
          outlineColor="#071933"
          anchorX="center"
          anchorY="middle"
        >
          {initialState.name}
        </Text>}
        {!civilian && crew && (
          <Text
            position={[0, -0.24, 0]}
            fontSize={0.17}
            fontWeight={800}
            color={crew.color}
            outlineWidth={0.03}
            outlineColor="#071933"
            anchorX="center"
            anchorY="middle"
          >
            {crew.name.toUpperCase()}
          </Text>
        )}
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
          <group ref={flipGroupRef}>
            <Avatar look={look} stateRef={avatarState} weapon={(weapon ?? initialState.weapon) || null} backItem={backItem || null} riot={police} lod={!!civilian} cheap={cheap} />
          </group>
          {held && <Handcuffs />}
        </group>
      </Suspense>
    </group>
  );
}

/** Anel no chão e coluna de luz à volta do lutador em sequência; pulsa devagar. */
function StreakAura({ strong }: { strong: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const k = 1 + Math.sin(clock.elapsedTime * (strong ? 6 : 4)) * 0.08;
    g.scale.set(k, 1, k);
  });
  const color = strong ? "#FF3B30" : "#FFB020";
  return (
    <group ref={ref}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.04}>
        <ringGeometry args={[0.5, strong ? 0.85 : 0.72, 32]} />
        <meshBasicMaterial color={color} transparent opacity={0.75} depthWrite={false} />
      </mesh>
      <mesh position-y={0.9}>
        <cylinderGeometry args={[0.55, 0.62, 1.8, 20, 1, true]} />
        <meshBasicMaterial color={color} transparent opacity={strong ? 0.22 : 0.13} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Algemas: dois aros cinzentos à frente das mãos. */
function Handcuffs() {
  return (
    <group position={[0, 0.95, 0.28]}>
      {[-0.07, 0.07].map((x) => (
        <mesh key={x} position={[x, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.055, 0.014, 6, 14]} />
          <meshBasicMaterial color="#cbd5e1" />
        </mesh>
      ))}
    </group>
  );
}

/** Anel no chão a piscar vermelho e azul por baixo dos agentes. */
function SirenRing() {
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    mat.current?.color.set(Math.floor(clock.elapsedTime * 6) % 2 === 0 ? "#EF4444" : "#3B82F6");
  });
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.035}>
      <ringGeometry args={[0.42, 0.56, 18]} />
      <meshBasicMaterial ref={mat} color="#EF4444" />
    </mesh>
  );
}
