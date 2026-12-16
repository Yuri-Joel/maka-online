"use client";

/**
 * Boneco animado com os modelos Kenney Animated Characters Protagonists (CC0).
 * Alterna entre adolescentes (small, medium) e adultos (large, feminine), com textura
 * procedural detalhada (kenneySkin.ts), chapéus/cabelos 3D e retargeting por altura da anca.
 */
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { ITEMS, type Anim, type FootwearKind, type HatKind, type WeaponKind } from "@maka/shared";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { WeaponMesh } from "@/components/game/WeaponProp";
import {
  getKenneySkinTexture,
  type HairStyle,
  type KenneyVariant,
  type ShirtStyle,
} from "@/components/game/avatar/kenneySkin";
import { flashing, frozen } from "@/lib/fx";

const ANIMS_URL = "/models/characters/kenney/cinevva-animations.glb";
const BASE_HIPS_Y = 1.564;

interface VariantSpec {
  url: string;
  scale: number;
  restHipsY: number;
  hatLift: number;
  hatScale: number;
  crownLift: number;
  backY: number;
}

const VARIANT_META: Record<KenneyVariant, VariantSpec> = {
  small: {
    url: "/models/characters/kenney/character-small.glb",
    scale: 0.43,
    restHipsY: 1.238,
    hatLift: 0.56,
    hatScale: 1.95,
    crownLift: 0.62,
    backY: 0.92,
  },
  medium: {
    url: "/models/characters/kenney/character-medium.glb",
    scale: 0.45,
    restHipsY: 1.564,
    hatLift: 0.43,
    hatScale: 1.65,
    crownLift: 0.48,
    backY: 1.04,
  },
  large: {
    url: "/models/characters/kenney/character-large.glb",
    scale: 0.585,
    restHipsY: 1.721,
    hatLift: 0.27,
    hatScale: 1.02,
    crownLift: 0.31,
    backY: 1.16,
  },
  feminine: {
    url: "/models/characters/kenney/character-feminine.glb",
    scale: 0.56,
    restHipsY: 1.721,
    hatLift: 0.26,
    hatScale: 0.97,
    crownLift: 0.295,
    backY: 1.11,
  },
};

useGLTF.preload(VARIANT_META.small.url);
useGLTF.preload(VARIANT_META.medium.url);
useGLTF.preload(VARIANT_META.large.url);
useGLTF.preload(VARIANT_META.feminine.url);
useGLTF.preload(ANIMS_URL);

/**
 * Estados de animação suportados pelos personagens (combate, locomoção, NPCs e poses de estúdio),
 * alimentados pelos clips CC0 da Cinevva Character Animation Library.
 */
export type AvatarAnim =
  | Anim
  | "run"
  | "talk"
  | "talk_phone"
  | "stroll"
  | "jump"
  | "idle_look"
  | "idle_arms"
  | "dance"
  | "celebrate"
  | "shoot";

export interface AvatarLook {
  sex: "male" | "female";
  shirt: string;
  pants: string;
  shoes: string;
  hair: string;
  /** tom de pele */
  skin?: string;
  /** largura e altura relativas */
  build?: { w: number; h: number };
  hat?: { kind: HatKind; color: string } | null;
  /** modelo Kenney explícito: adolescentes (small, medium) ou adultos (large, feminine) */
  modelVariant?: KenneyVariant;
  /** tipo de calçado (chinelos vs ténis) */
  footwear?: FootwearKind;
  /** usar calções em vez de calças compridas */
  shorts?: boolean;
  /** padrão camuflado */
  camo?: boolean;
  /** estilo da parte superior */
  shirtStyle?: ShirtStyle;
  /** estilo do corte/penteado */
  hairStyle?: HairStyle;
}

export interface AvatarState {
  anim: AvatarAnim;
  /** muda a cada acção nova do servidor: recomeça a animação do golpe */
  actionId?: number;
  /** velocidade a que anda (m/s), para acertar o passo da animação */
  speed?: number;
  /** id do jogador, para os efeitos dos golpes (clarão branco, hit-stop) */
  id?: string;
}

/** Animação da biblioteca Cinevva (retargetizada para Kenney) para cada estado do jogo. */
const CLIP: Record<AvatarAnim, { name: string; once?: boolean; seconds?: number }> = {
  idle: { name: "Idle" },
  idle_look: { name: "IdleLook" },
  idle_arms: { name: "IdleArms" },
  talk: { name: "Talk" },
  talk_phone: { name: "TalkPhone" },
  walk: { name: "Walk" },
  stroll: { name: "Stroll" },
  run: { name: "Run" },
  jump: { name: "Jump", once: true, seconds: 0.65 },
  punch_l: { name: "PunchJab", once: true, seconds: 0.28 },
  punch_r: { name: "PunchCross", once: true, seconds: 0.28 },
  hook: { name: "Kick", once: true, seconds: 0.44 },
  grab: { name: "Grab", once: true, seconds: 0.7 },
  block: { name: "Block" },
  throw: { name: "Throw", once: true, seconds: 0.38 },
  shoot: { name: "Shoot", once: true, seconds: 0.28 },
  hit: { name: "Hit", once: true, seconds: 0.34 },
  down: { name: "Death1", once: true, seconds: 0.85 },
  out: { name: "Death2", once: true, seconds: 0.85 },
  dance: { name: "Dance" },
  celebrate: { name: "Celebrate", once: true, seconds: 1.5 },
};

const IDLE_STATE: AvatarState = { anim: "idle" };
const ACTION_SECONDS: Partial<Record<AvatarAnim, number>> = { hook: 0.42, grab: 0.7 };

type AvatarMaterial = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;

function resolveVariant(look: AvatarLook): KenneyVariant {
  if (look.modelVariant) return look.modelVariant;
  if (look.build && look.build.w <= 0.94) return "medium";
  return look.sex === "female" ? "feminine" : "large";
}

function resolveFootwear(look: AvatarLook): FootwearKind {
  if (look.footwear) return look.footwear;
  const s = (look.shoes ?? "").toLowerCase();
  return s === "#1d4ed8" || s === "#b91c1c" || s === "#6b4423" ? "chinelos" : "tenis";
}

/**
 * Cache das animações retargetizadas por variante para evitar clonar keyframes repetidamente
 * e garantir que HipsCtrl acompanha exactamente a altura da anca de cada modelo.
 */
const retargetedClipCache = new WeakMap<THREE.AnimationClip[], Map<KenneyVariant, THREE.AnimationClip[]>>();

function getRetargetedClips(
  baseClips: THREE.AnimationClip[],
  variant: KenneyVariant,
): THREE.AnimationClip[] {
  let byVariant = retargetedClipCache.get(baseClips);
  if (!byVariant) {
    byVariant = new Map();
    retargetedClipCache.set(baseClips, byVariant);
  }
  const cached = byVariant.get(variant);
  if (cached) return cached;

  const ratio = VARIANT_META[variant].restHipsY / BASE_HIPS_Y;
  const retargeted = baseClips.map((src) => {
    const clip = src.clone();
    if (Math.abs(ratio - 1) > 1e-4) {
      for (const track of clip.tracks) {
        if (track.name === "HipsCtrl.position") {
          const vals = Float32Array.from(track.values);
          for (let i = 0; i < vals.length; i++) vals[i] *= ratio;
          track.values = vals;
        }
      }
    }
    return clip;
  });

  byVariant.set(variant, retargeted);
  return retargeted;
}

interface Bones {
  upperChest?: THREE.Bone;
  chest?: THREE.Bone;
  upperL?: THREE.Bone;
  upperR?: THREE.Bone;
  lowerL?: THREE.Bone;
  lowerR?: THREE.Bone;
  handR?: THREE.Bone;
  head?: THREE.Bone;
}

export function Avatar({
  look,
  stateRef,
  onHead,
  weapon,
  backItem,
  riot = false,
  lod = false,
  cheap = false,
}: {
  look: AvatarLook;
  stateRef: React.RefObject<AvatarState | null>;
  /** chamado a cada frame com o topo da cabeça (no espaço do boneco), p.ex. para a bacia da zungueira */
  onHead?: (local: THREE.Vector3) => void;
  weapon?: WeaponKind | null;
  /** objecto guardado: pendurado às costas ou à cintura */
  backItem?: WeaponKind | null;
  /** polícia: farda completa com boné policial + escudo anti-motim */
  riot?: boolean;
  /** figurantes: longe da câmara, a animação avança só de 3 em 3 imagens */
  lod?: boolean;
  /** telemóvel ou gráficos baixos: material Lambert em vez de PBR */
  cheap?: boolean;
}) {
  const variant = resolveVariant(look);
  const meta = VARIANT_META[variant];

  const { scene } = useGLTF(meta.url);
  const { animations } = useGLTF(ANIMS_URL);

  const skinColor = look.skin || "#6f422b";
  const shirtColor = look.shirt || "#0057B8";
  const pantsColor = look.pants || "#25456b";
  const shoesColor = look.shoes || "#e5e7eb";
  const hairColor = look.hair || "#141010";
  const footwear = resolveFootwear(look);
  const shorts = look.shorts ?? (variant === "small" || (variant === "medium" && footwear === "chinelos"));
  const camo = look.camo ?? pantsColor.toLowerCase() === "#4d5d2f";
  const shirtStyle: ShirtStyle =
    look.shirtStyle ??
    (riot ? "police" : variant === "small" ? "tank" : variant === "medium" ? "tee" : "street");
  const hairStyle: HairStyle =
    look.hairStyle ??
    (look.sex === "female"
      ? shirtStyle === "zungueira"
        ? "headwrap"
        : "braids"
      : variant === "small"
        ? "hightop"
        : "fade");

  const skinTexture = useMemo(
    () =>
      getKenneySkinTexture({
        variant,
        sex: look.sex,
        skin: skinColor,
        shirt: shirtColor,
        pants: pantsColor,
        shoes: shoesColor,
        hair: hairColor,
        footwear,
        shorts,
        camo,
        shirtStyle,
        hairStyle,
      }),
    [
      variant,
      look.sex,
      skinColor,
      shirtColor,
      pantsColor,
      shoesColor,
      hairColor,
      footwear,
      shorts,
      camo,
      shirtStyle,
      hairStyle,
    ],
  );

  const rig = useMemo(() => {
    const model = cloneSkinned(scene) as THREE.Group;
    const materials: AvatarMaterial[] = [];

    model.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      mesh.frustumCulled = false;
      mesh.castShadow = !cheap;
      mesh.receiveShadow = !cheap;

      const mat: AvatarMaterial = cheap
        ? new THREE.MeshLambertMaterial({
            map: skinTexture,
            color: "#ffffff",
            side: THREE.DoubleSide,
          })
        : new THREE.MeshStandardMaterial({
            map: skinTexture,
            color: "#ffffff",
            roughness: 0.72,
            metalness: 0.04,
            side: THREE.DoubleSide,
          });
      mesh.material = mat;
      materials.push(mat);
    });

    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map<string, THREE.AnimationAction>();
    const clips = getRetargetedClips(animations, variant);
    for (const clip of clips) actions.set(clip.name, mixer.clipAction(clip));
    return { model, mixer, actions, materials };
  }, [scene, animations, variant, skinTexture, cheap]);

  const bones = useRef<Bones>({});
  const current = useRef<{ key: string; action: THREE.AnimationAction | null; fade: number }>({
    key: "",
    action: null,
    fade: 0.2,
  });
  const weights = useRef(new Map<THREE.AnimationAction, number>());
  const actionT = useRef(1);
  const weaponRef = useRef<THREE.Group>(null);
  const lodAcc = useRef(0);
  const lodFrame = useRef(0);
  const flashOn = useRef(false);
  const hatRef = useRef<THREE.Group>(null);
  const rootRef = useRef<THREE.Group>(null);
  const morotePivotRef = useRef<THREE.Group>(null);
  const mats = useRef<AvatarMaterial[]>([]);

  useEffect(() => {
    const find = (name: string) => rig.model.getObjectByName(name) as THREE.Bone | undefined;
    mats.current = rig.materials;
    bones.current = {
      upperChest: find("UpperChest"),
      chest: find("Chest"),
      upperL: find("LeftArm"),
      upperR: find("RightArm"),
      lowerL: find("LeftForeArm"),
      lowerR: find("RightForeArm"),
      handR: find("RightHand") ?? find("RightForeArm"),
      head: find("Head"),
    };

    const idle = rig.actions.get(CLIP.idle.name);
    if (idle) {
      idle.reset().setLoop(THREE.LoopRepeat, Infinity).play();
      idle.setEffectiveWeight(1);
      weights.current = new Map([[idle, 1]]);
      current.current = { key: "idle:", action: idle, fade: 0.2 };
      rig.mixer.update(0);
    }

    return () => {
      rig.mixer.stopAllAction();
      for (const m of rig.materials) m.dispose();
    };
  }, [rig]);

  const tmp = useMemo(
    () => ({
      q1: new THREE.Quaternion(),
      q2: new THREE.Quaternion(),
      q3: new THREE.Quaternion(),
      v: new THREE.Vector3(),
      v2: new THREE.Vector3(),
      m: new THREE.Matrix4(),
      frustum: new THREE.Frustum(),
      sphere: new THREE.Sphere(new THREE.Vector3(), 1.25),
      e: new THREE.Euler(),
    }),
    [],
  );

  useFrame(({ camera }, delta) => {
    const s = stateRef.current ?? IDLE_STATE;
    const root = rootRef.current;
    if (!root) return;

    root.getWorldPosition(tmp.v);
    tmp.sphere.center.set(tmp.v.x, tmp.v.y + 0.9, tmp.v.z);
    tmp.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    tmp.frustum.setFromProjectionMatrix(tmp.m);
    const onScreen = tmp.frustum.intersectsSphere(tmp.sphere);
    if (root.visible !== onScreen) root.visible = onScreen;
    if (!onScreen) return;

    const spec = CLIP[s.anim];
    const key = `${s.anim}:${spec.once ? (s.actionId ?? 0) : ""}`;
    const cur = current.current;
    const w = weights.current;

    if (key !== cur.key) {
      const next = rig.actions.get(spec.name) ?? null;
      if (next) {
        next.reset();
        next.setLoop(spec.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
        next.clampWhenFinished = !!spec.once;
        next.timeScale = spec.seconds ? next.getClip().duration / spec.seconds : 1;
        next.play();
        if (!w.has(next)) w.set(next, w.size === 0 ? 1 : 0);
      }
      cur.key = key;
      cur.action = next;
      cur.fade = spec.once ? 0.08 : 0.18;
      actionT.current = 0;
    }

    if (cur.action) {
      if (s.anim === "walk") cur.action.timeScale = (s.speed ?? 3.4) / 3.2;
      else if (s.anim === "run") cur.action.timeScale = (s.speed ?? 5.5) / 5.2;
      else if (s.anim === "stroll") cur.action.timeScale = (s.speed ?? 1.4) / 1.5;
    }

    const step = Math.min(delta, 0.1) / cur.fade;
    let sum = 0;
    for (const [a, v] of w) {
      const nv = a === cur.action ? Math.min(1, v + step) : Math.max(0, v - step);
      if (nv <= 0.001 && a !== cur.action) {
        a.stop();
        w.delete(a);
        continue;
      }
      w.set(a, nv);
      sum += nv;
    }
    if (sum <= 0.001 && cur.action) {
      w.set(cur.action, 1);
      sum = 1;
    }
    for (const [a, v] of w) a.setEffectiveWeight(v / sum);

    const now = performance.now();
    const stopped = s.id ? frozen(s.id, now) : false;
    if (lod && camera.position.distanceTo(tmp.v) > LOD_DIST) {
      lodAcc.current += delta;
      if (++lodFrame.current % 3 === 0) {
        if (!stopped) rig.mixer.update(Math.min(lodAcc.current, 0.2));
        lodAcc.current = 0;
      }
    } else if (!stopped) {
      rig.mixer.update(Math.min(delta, 0.1));
    }

    const flash = s.id ? flashing(s.id, now) : false;
    if (flash !== flashOn.current) {
      flashOn.current = flash;
      for (const m of mats.current) {
        const e = flash ? 0.85 : 0;
        m.emissive.setRGB(e, e, e);
      }
    }

    // Morote Seoi Nage (grab em 3 fases sobre 0.70 s) + reforço de rotação de tronco no gancho
    const dur = ACTION_SECONDS[s.anim];
    actionT.current = dur ? Math.min(1, actionT.current + delta / dur) : 1;
    const strike = dur ? Math.sin(actionT.current * Math.PI) : 0;
    const b = bones.current;
    const model = rig.model;
    const pivot = morotePivotRef.current;

    if (s.anim === "grab" && pivot) {
      const t = actionT.current;
      let spinY = 0;
      let dropY = 0;
      let leanForward = 0;
      let armRaise = 0;

      if (t < 0.34) {
        // Fase 1: Pega e giro de 180° para encaixar a anca por baixo
        const k = Math.sin((t / 0.34) * (Math.PI / 2));
        spinY = Math.PI * 0.92 * k;
        dropY = -0.24 * k;
        leanForward = 0.25 * k;
        armRaise = -1.65 * k;
      } else if (t < 0.68) {
        // Fase 2: Explosão das pernas + puxada por cima do ombro
        const k = (t - 0.34) / 0.34;
        const heave = Math.sin(k * Math.PI);
        spinY = Math.PI * 0.92 * (1 - k * 0.15);
        dropY = -0.24 * (1 - k) + 0.04 * k;
        leanForward = 0.25 + 0.75 * heave;
        armRaise = -1.65 + 1.15 * k;
      } else {
        // Fase 3: Desfazer giro encarando o adversário projectado
        const k = (t - 0.68) / 0.32;
        spinY = Math.PI * 0.92 * 0.85 * (1 - k);
        dropY = 0.04 * (1 - k);
        leanForward = 0.25 * (1 - k);
        armRaise = -0.5 * (1 - k);
      }

      pivot.rotation.y = spinY;
      pivot.position.y = dropY;
      pivot.updateMatrixWorld(true);

      const X = tmp.v2.set(1, 0, 0);
      rotateInModelSpace(model, b.upperChest ?? b.chest, X, leanForward, tmp);
      rotateInModelSpace(model, b.upperL, X, armRaise, tmp);
      rotateInModelSpace(model, b.upperR, X, armRaise - 0.2, tmp);
      rotateInModelSpace(model, b.lowerL, X, -1.15, tmp);
      rotateInModelSpace(model, b.lowerR, X, -1.35, tmp);
    } else {
      if (pivot && (Math.abs(pivot.rotation.y) > 1e-3 || Math.abs(pivot.position.y) > 1e-3)) {
        pivot.rotation.y = THREE.MathUtils.lerp(pivot.rotation.y, 0, Math.min(1, delta * 18));
        pivot.position.y = THREE.MathUtils.lerp(pivot.position.y, 0, Math.min(1, delta * 18));
        pivot.updateMatrixWorld(true);
      }
      if (s.anim === "hook") {
        model.updateMatrixWorld(true);
        rotateInModelSpace(model, b.upperChest ?? b.chest, tmp.v2.set(0, 1, 0), 0.35 * strike, tmp);
      }
    }
    const needsBones = s.anim === "hook" || s.anim === "grab";

    if (onHead && b.head) {
      model.updateMatrixWorld(true);
      const p = b.head.getWorldPosition(tmp.v);
      root.worldToLocal(p);
      p.y += meta.crownLift;
      onHead(p);
    }

    // Chapéu / cabelo 3D acompanha a cabeça em coordenadas métricas do boneco
    const hat = hatRef.current;
    if (hat && b.head) {
      const lying = s.anim === "down" || s.anim === "out";
      hat.visible = !lying;
      if (!lying) {
        model.updateMatrixWorld(true);
        const hp = b.head.getWorldPosition(tmp.v);
        const hq = b.head.getWorldQuaternion(tmp.q1);
        const invRoot = tmp.q2.copy(root.getWorldQuaternion(tmp.q3)).invert();
        hat.position.copy(root.worldToLocal(hp));
        hat.quaternion.copy(invRoot.multiply(hq));
      }
    }

    // Arma na mão ou escudo levantado à frente do peito
    if (weaponRef.current && weapon && ITEMS[weapon].shield && s.anim === "block") {
      weaponRef.current.position.set(0.05, weapon === "tabua" ? 0.62 : 0.85, 0.42);
      weaponRef.current.quaternion.setFromEuler(tmp.e.set(-Math.PI / 2, 0, 0));
    } else if (weaponRef.current && b.handR) {
      if (!needsBones) model.updateMatrixWorld(true);
      const wp = b.handR.getWorldPosition(tmp.v);
      const wq = b.handR.getWorldQuaternion(tmp.q1);
      const invRoot = tmp.q2.copy(root.getWorldQuaternion(tmp.q3)).invert();
      weaponRef.current.position.copy(root.worldToLocal(wp));
      weaponRef.current.quaternion.copy(invRoot.multiply(wq));
    }
  });

  // só a farda da polícia leva o boné (a SIC anda à paisana, os militares de gorro)
  const showPoliceCap = shirtStyle === "police";
  // os chifres não tapam o cabelo: desenha-se o cabelo e os chifres por cima
  const horns = look.hat?.kind === "chifres";
  const showHairVolume = !showPoliceCap && (!look.hat || horns) && hairStyle !== "headwrap";

  return (
    <group ref={rootRef} scale={look.build ? [look.build.w, look.build.h, look.build.w] : 1}>
      <group ref={morotePivotRef}>
        <group scale={meta.scale}>
          <primitive object={rig.model} />
        </group>
        {backItem && <BackItem kind={backItem} y={meta.backY} />}
      </group>

      {(showPoliceCap || look.hat || showHairVolume) && (
        <group ref={hatRef}>
          <group position={[0, meta.hatLift, 0]} scale={[meta.hatScale, meta.hatScale, meta.hatScale * 1.12]}>
            {showPoliceCap ? (
              <PoliceCapMesh />
            ) : look.hat && horns ? (
              <>
                {showHairVolume && <HairCrownMesh style={hairStyle} color={look.hair} />}
                <HatMesh kind={look.hat.kind} color={look.hat.color} />
              </>
            ) : look.hat ? (
              <HatMesh kind={look.hat.kind} color={look.hat.color} />
            ) : (
              <HairCrownMesh style={hairStyle} color={look.hair} />
            )}
          </group>
        </group>
      )}

      {weapon && (
        <group ref={weaponRef}>
          <group rotation={[Math.PI / 2, 0, 0]} position={[0, -0.04, 0.04]}>
            <WeaponMesh kind={weapon} riot={riot} />
          </group>
        </group>
      )}
    </group>
  );
}

/** Objecto guardado, preso às costas ou à cintura (em metros). */
function BackItem({ kind, y }: { kind: WeaponKind; y: number }) {
  const big = kind === "catana" || kind === "pau" || kind === "tabua" || kind === "bidao";
  return big ? (
    <group position={[0, y, -0.22]} rotation={[0, 0, 0.6]} scale={0.8}>
      <WeaponMesh kind={kind} />
    </group>
  ) : (
    <group position={[-0.22, y - 0.22, 0]} rotation={[0, 0, -0.3]} scale={0.6}>
      <WeaponMesh kind={kind} />
    </group>
  );
}

/** Figurantes a mais do que isto da câmara animam a um terço do ritmo (m). */
const LOD_DIST = 22;

/** Quepe policial angolano com pala escura, faixa dourada e emblema frontal. */
function PoliceCapMesh() {
  return (
    <group position={[0, -0.02, 0]}>
      {/* Copa azul-escura */}
      <mesh position={[0, 0.04, -0.01]} scale={[1.15, 0.72, 1.15]}>
        <cylinderGeometry args={[0.132, 0.115, 0.09, 14]} />
        <meshStandardMaterial color="#14294D" roughness={0.65} />
      </mesh>
      {/* Fita dourada */}
      <mesh position={[0, 0.002, -0.005]}>
        <cylinderGeometry args={[0.118, 0.118, 0.024, 14]} />
        <meshStandardMaterial color="#FFD100" roughness={0.4} metalness={0.35} />
      </mesh>
      {/* Pala preta brilhante */}
      <mesh position={[0, -0.008, 0.12]} rotation={[0.16, 0, 0]}>
        <boxGeometry args={[0.18, 0.016, 0.11]} />
        <meshStandardMaterial color="#090d16" roughness={0.3} />
      </mesh>
      {/* Estrela/crachá frontal */}
      <mesh position={[0, 0.048, 0.132]}>
        <octahedronGeometry args={[0.024, 0]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.25} metalness={0.75} />
      </mesh>
    </group>
  );
}

/** Volume 3D discreto de cabelo para dar silhueta distinta a adolescentes e adultos. */
function HairCrownMesh({ style, color }: { style: HairStyle; color: string }) {
  const hairCol = color && color !== "#141010" ? "#161110" : "#15100f";
  if (style === "hightop") {
    return (
      <mesh position={[0, 0.008, -0.005]} scale={[0.98, 0.6, 0.98]}>
        <boxGeometry args={[0.21, 0.11, 0.21]} />
        <meshStandardMaterial color={hairCol} roughness={0.95} />
      </mesh>
    );
  }
  if (style === "puffs") {
    return (
      <group>
        <mesh position={[-0.1, 0.02, -0.03]}>
          <sphereGeometry args={[0.068, 10, 8]} />
          <meshStandardMaterial color={hairCol} roughness={0.95} />
        </mesh>
        <mesh position={[0.1, 0.02, -0.03]}>
          <sphereGeometry args={[0.068, 10, 8]} />
          <meshStandardMaterial color={hairCol} roughness={0.95} />
        </mesh>
      </group>
    );
  }
  if (style === "braids") {
    return (
      <group>
        <mesh position={[0, -0.02, -0.02]} scale={[1.05, 0.48, 1.05]}>
          <sphereGeometry args={[0.125, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={hairCol} roughness={0.9} />
        </mesh>
        {/* Coque / trança presa atrás */}
        <mesh position={[0, -0.04, -0.14]}>
          <sphereGeometry args={[0.055, 8, 8]} />
          <meshStandardMaterial color={hairCol} roughness={0.9} />
        </mesh>
      </group>
    );
  }
  // fade / buzz: volume baixo bem rente ao topo
  return (
    <mesh position={[0, -0.028, -0.006]} scale={[1.02, 0.34, 1.02]}>
      <boxGeometry args={[0.225, 0.065, 0.225]} />
      <meshStandardMaterial color={hairCol} roughness={0.95} />
    </mesh>
  );
}

/** Chapéus simples (de cima ou em estúdio). O boneco olha para +Z. */
function HatMesh({ kind, color }: { kind: HatKind; color: string }) {
  switch (kind) {
    case "bone":
      return (
        <group>
          <mesh position={[0, -0.015, -0.01]} scale={[1.08, 0.62, 1.08]}>
            <sphereGeometry args={[0.122, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color={color} roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.008, 0.12]}>
            <boxGeometry args={[0.18, 0.016, 0.11]} />
            <meshStandardMaterial color={color} roughness={0.78} />
          </mesh>
        </group>
      );
    case "chapeu":
      return (
        <group>
          <mesh position={[0, 0.0, 0]}>
            <cylinderGeometry args={[0.24, 0.24, 0.016, 16]} />
            <meshStandardMaterial color={color} roughness={0.95} />
          </mesh>
          <mesh position={[0, 0.052, 0]}>
            <cylinderGeometry args={[0.105, 0.125, 0.1, 12]} />
            <meshStandardMaterial color={color} roughness={0.95} />
          </mesh>
        </group>
      );
    case "gorro":
      return (
        <mesh position={[0, -0.025, -0.01]} scale={[1.06, 0.86, 1.06]}>
          <sphereGeometry args={[0.126, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={color} roughness={1} />
        </mesh>
      );
    case "lenco":
      return (
        <group>
          <mesh position={[0, -0.03, -0.005]} scale={[1.06, 0.52, 1.06]}>
            <sphereGeometry args={[0.123, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color={color} roughness={0.9} />
          </mesh>
          <mesh position={[0, -0.05, -0.13]} rotation={[0.5, 0, 0]}>
            <boxGeometry args={[0.06, 0.02, 0.08]} />
            <meshStandardMaterial color={color} roughness={0.9} />
          </mesh>
        </group>
      );
    case "chifres":
      // dois chifres curvos (cada um em dois troços: a base inclinada para fora, a ponta a voltar para cima)
      return (
        <group position={[0, 0.0, 0.02]}>
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 0.075, 0.01, 0]} rotation={[0.15, 0, -side * 0.75]}>
              <mesh position={[0, 0.045, 0]}>
                <coneGeometry args={[0.032, 0.1, 8]} />
                <meshStandardMaterial color={color} roughness={0.6} />
              </mesh>
              <mesh position={[side * 0.025, 0.115, 0]} rotation={[0, 0, side * 0.7]}>
                <coneGeometry args={[0.02, 0.075, 8]} />
                <meshStandardMaterial color={color} roughness={0.6} />
              </mesh>
            </group>
          ))}
        </group>
      );
  }
}

/** Roda um osso `angle` radianos em torno de um eixo no espaço do boneco. */
function rotateInModelSpace(
  model: THREE.Object3D,
  bone: THREE.Bone | undefined,
  axis: THREE.Vector3,
  angle: number,
  t: { q1: THREE.Quaternion; q2: THREE.Quaternion; q3: THREE.Quaternion },
) {
  if (!bone?.parent || Math.abs(angle) < 1e-4) return;
  const modelQ = model.getWorldQuaternion(t.q1);
  const worldAxis = axis.clone().applyQuaternion(modelQ);
  const delta = t.q2.setFromAxisAngle(worldAxis, angle);
  const boneWorld = bone.getWorldQuaternion(t.q3);
  const newWorld = delta.multiply(boneWorld);
  const parentWorld = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parentWorld.invert().multiply(newWorld));
  bone.updateMatrixWorld(true);
}
