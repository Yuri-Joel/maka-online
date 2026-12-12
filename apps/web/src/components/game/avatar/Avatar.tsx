"use client";

/**
 * Boneco animado (Quaternius Universal Base Characters + Universal Animation Library, CC0).
 * Os modelos e as animações são preparados por tools/asset-pipeline (build-characters.mjs e build-anims.mjs).
 *
 * A roupa é pintada aqui: o modelo traz uma máscara por vértice (R camisola, G calças, B sapatos, A cabelo),
 * e cada boneco recebe as suas cores (camisola da equipa, roupa dos figurantes, pano da zungueira).
 * A guarda e o gancho não existem na biblioteca: são feitos rodando ossos por cima da animação.
 */
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { ITEMS, type Anim, type HatKind, type WeaponKind } from "@maka/shared";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { WeaponMesh } from "@/components/game/WeaponProp";
import { flashing, frozen } from "@/lib/fx";

/** Versão leve (build-lod.mjs): ~2,4 mil triângulos, sem olhos. De cima, a 12 m, não se nota a diferença. */
const MODELS = {
  male: "/models/characters/male-lo.glb",
  female: "/models/characters/female-lo.glb",
} as const;
const ANIMS_URL = "/models/characters/animations.glb";
useGLTF.preload(MODELS.male);
useGLTF.preload(MODELS.female);
useGLTF.preload(ANIMS_URL);

/** "stroll": passeio dos figurantes; "run": a fugir; "talk": parado a conversar */
export type AvatarAnim = Anim | "run" | "talk" | "stroll";

export interface AvatarLook {
  sex: "male" | "female";
  shirt: string;
  pants: string;
  shoes: string;
  hair: string;
  /** tom de pele (sem ele fica o da textura) */
  skin?: string;
  /** largura e altura relativas */
  build?: { w: number; h: number };
  hat?: { kind: HatKind; color: string } | null;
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

/** Animação da biblioteca para cada estado do jogo, e duração desejada (s) para os golpes. */
const CLIP: Record<AvatarAnim, { name: string; once?: boolean; seconds?: number }> = {
  idle: { name: "Idle_Loop" },
  talk: { name: "Idle_Talking_Loop" },
  walk: { name: "Jog_Fwd_Loop" },
  stroll: { name: "Walk_Loop" },
  run: { name: "Sprint_Loop" },
  punch_l: { name: "Punch_Jab", once: true, seconds: 0.3 },
  punch_r: { name: "Punch_Cross", once: true, seconds: 0.3 },
  hook: { name: "Punch_Cross", once: true, seconds: 0.45 },
  grab: { name: "Push_Loop" },
  block: { name: "Idle_Loop" },
  throw: { name: "Punch_Cross", once: true, seconds: 0.38 },
  hit: { name: "Hit_Chest", once: true, seconds: 0.35 },
  down: { name: "Death01", once: true, seconds: 0.9 },
  out: { name: "Death01", once: true, seconds: 0.9 },
};
const IDLE_STATE: AvatarState = { anim: "idle" };
/** durações dos golpes (as do servidor estão em ATTACKS e GRAB) */
const ACTION_SECONDS: Partial<Record<AvatarAnim, number>> = { hook: 0.42, grab: 0.7 };


/** Roupa pintada por cima da textura, conservando as sombras e os vincos do corpo. */
type AvatarMaterial = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;

/**
 * Material simples (Lambert) com a mesma textura e cor: no telemóvel o PBR (MeshStandardMaterial) é dos shaders mais
 * caros por píxel, e com esta câmara de cima e bonecos pequenos não se nota a diferença.
 */
function toLambert(base: THREE.MeshStandardMaterial): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    map: base.map,
    color: base.color,
    vertexColors: base.vertexColors,
    transparent: base.transparent,
    opacity: base.opacity,
    side: base.side,
  });
}

function dressMaterial(base: THREE.MeshStandardMaterial, look: AvatarLook, cheap: boolean): AvatarMaterial {
  const m: AvatarMaterial = cheap ? toLambert(base) : base.clone();
  // a cor por vértice é a máscara da roupa, não uma cor: lemo-la nós (e o three não a multiplica)
  m.vertexColors = false;
  const u = {
    uShirt: { value: new THREE.Color(look.shirt) },
    uPants: { value: new THREE.Color(look.pants) },
    uShoes: { value: new THREE.Color(look.shoes) },
    uHair: { value: new THREE.Color(look.hair) },
    uSkin: { value: new THREE.Color(look.skin ?? "#000000") },
    uSkinOn: { value: look.skin ? 1 : 0 },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 color;\nvarying vec4 vMask;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMask = color;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec4 vMask;\nuniform vec3 uShirt;\nuniform vec3 uPants;\nuniform vec3 uShoes;\nuniform vec3 uHair;\nuniform vec3 uSkin;\nuniform float uSkinOn;",
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
  {
    float shade = 0.7 + 0.6 * dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    // pele: o que não é roupa nem cabelo
    float bare = (1.0 - step(0.5, vMask.r)) * (1.0 - step(0.5, vMask.g)) * (1.0 - step(0.5, vMask.b)) * (1.0 - step(0.5, vMask.a));
    diffuseColor.rgb = mix(diffuseColor.rgb, uSkin * (0.55 + 0.9 * dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), bare * uSkinOn);
    diffuseColor.rgb = mix(diffuseColor.rgb, uShirt * shade, step(0.5, vMask.r));
    diffuseColor.rgb = mix(diffuseColor.rgb, uPants * shade, step(0.5, vMask.g));
    diffuseColor.rgb = mix(diffuseColor.rgb, uShoes * shade, step(0.5, vMask.b));
    diffuseColor.rgb = mix(diffuseColor.rgb, uHair, step(0.5, vMask.a) * 0.92);
  }`,
      );
  };
  m.customProgramCacheKey = () => (cheap ? "maka-dress-lambert" : "maka-dress");
  if (m instanceof THREE.MeshStandardMaterial) {
    m.roughness = 0.85;
    m.metalness = 0;
  }
  return m;
}

interface Bones {
  thighR?: THREE.Bone;
  calfR?: THREE.Bone;
  spine1?: THREE.Bone;
  spine2?: THREE.Bone;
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
  /** chamado a cada frame com a posição da cabeça (no espaço do boneco), p.ex. para a bacia da zungueira */
  onHead?: (local: THREE.Vector3) => void;
  weapon?: WeaponKind | null;
  /** objecto guardado: pendurado às costas (armas compridas e escudos) ou à cintura (pedra, garrafa, faca) */
  backItem?: WeaponKind | null;
  /** polícia: o escudo (tábua) é desenhado como escudo anti-motim */
  riot?: boolean;
  /** figurantes: longe da câmara, a animação avança só de 3 em 3 imagens */
  lod?: boolean;
  /** telemóvel ou gráficos baixos: material Lambert em vez de PBR */
  cheap?: boolean;
}) {
  const { scene } = useGLTF(MODELS[look.sex]);
  const { animations } = useGLTF(ANIMS_URL);

  const rig = useMemo(() => {
    const model = cloneSkinned(scene) as THREE.Group;
    model.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      mesh.frustumCulled = false; // a caixa do bind pose não segue a animação
      // sobrancelhas: não se vêem com a câmara de cima e custavam uma malha com ossos (e uma chamada) por boneco
      if (/eyebrow/i.test(mesh.name)) {
        mesh.visible = false;
        return;
      }
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mesh.geometry.getAttribute("color")) mesh.material = dressMaterial(mat, look, cheap);
      else if (cheap) mesh.material = toLambert(mat);
      else {
        const c = mat.clone();
        c.roughness = 0.6;
        mesh.material = c;
      }
    });
    const materials: AvatarMaterial[] = [];
    model.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh && mesh.visible) materials.push(mesh.material as AvatarMaterial);
    });
    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of animations) actions.set(clip.name, mixer.clipAction(clip));
    return { model, mixer, actions, materials };
  }, [scene, animations, look, cheap]);

  const bones = useRef<Bones>({});
  const current = useRef<{ key: string; action: THREE.AnimationAction | null; fade: number }>({
    key: "",
    action: null,
    fade: 0.2,
  });
  /** peso de cada animação activa (para as transições) */
  const weights = useRef(new Map<THREE.AnimationAction, number>());
  const actionT = useRef(1);
  const weaponRef = useRef<THREE.Group>(null);
  const lodAcc = useRef(0);
  const lodFrame = useRef(0);
  const flashOn = useRef(false);
  const hatRef = useRef<THREE.Group>(null);
  const rootRef = useRef<THREE.Group>(null);
  /** materiais deste boneco (para o clarão), guardados no efeito como os ossos */
  const mats = useRef<AvatarMaterial[]>([]);

  useEffect(() => {
    const find = (name: string) => rig.model.getObjectByName(name) as THREE.Bone | undefined;
    mats.current = rig.materials;
    bones.current = {
      thighR: find("thigh_r"),
      calfR: find("calf_r"),
      spine1: find("spine_01"),
      spine2: find("spine_02"),
      upperL: find("upperarm_l"),
      upperR: find("upperarm_r"),
      lowerL: find("lowerarm_l"),
      lowerR: find("lowerarm_r"),
      handR: find("hand_r") ?? find("lowerarm_r"),
      head: find("Head"),
    };
    // começa logo parado (Idle), antes do primeiro estado: senão aparece em pose T até ao primeiro input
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
      rig.model.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        // só os materiais copiados por este boneco (as sobrancelhas escondidas usam o original, partilhado)
        if (mesh.isSkinnedMesh && mesh.visible) (mesh.material as THREE.Material).dispose();
      });
    };
  }, [rig]);

  const tmp = useMemo(
    () => ({
      q1: new THREE.Quaternion(),
      q2: new THREE.Quaternion(),
      q3: new THREE.Quaternion(),
      v: new THREE.Vector3(),
      m: new THREE.Matrix4(),
      frustum: new THREE.Frustum(),
      sphere: new THREE.Sphere(new THREE.Vector3(), 1.2),
      e: new THREE.Euler(),
    }),
    [],
  );

  useFrame(({ camera }, delta) => {
    const s = stateRef.current ?? IDLE_STATE;
    const root = rootRef.current;
    if (!root) return;
    // fora do ecrã: nem se desenha nem se anima (os bonecos têm frustumCulled desligado por causa dos ossos)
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
      cur.fade = spec.once ? 0.08 : 0.2;
      actionT.current = 0;
    }
    // passo da animação de andar acertado à velocidade real
    if (cur.action && s.speed) {
      if (s.anim === "walk") cur.action.timeScale = s.speed / 3.2;
      else if (s.anim === "run") cur.action.timeScale = s.speed / 5.5;
      else if (s.anim === "stroll") cur.action.timeScale = s.speed / 1.4;
    }
    // transições: a animação actual sobe, as outras descem, e os pesos somam sempre 1
    // (com menos de 1, o three mistura a pose T e os braços abrem)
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
    // hit-stop: no impacto, quem bate e quem leva ficam parados um instante (dá peso ao golpe)
    const now = performance.now();
    const stopped = s.id ? frozen(s.id, now) : false;
    if (lod && camera.position.distanceTo(tmp.v) > LOD_DIST) {
      // longe: junta o tempo e anima de 3 em 3 imagens (menos trabalho com 15 figurantes)
      lodAcc.current += delta;
      if (++lodFrame.current % 3 === 0) {
        if (!stopped) rig.mixer.update(Math.min(lodAcc.current, 0.2));
        lodAcc.current = 0;
      }
    } else if (!stopped) rig.mixer.update(Math.min(delta, 0.1));
    // clarão branco de quem levou o golpe
    const flash = s.id ? flashing(s.id, now) : false;
    if (flash !== flashOn.current) {
      flashOn.current = flash;
      for (const m of mats.current) {
        const e = flash ? 0.85 : 0;
        m.emissive.setRGB(e, e, e);
      }
    }

    // golpes que a biblioteca não tem: rodar ossos por cima da animação
    const dur = ACTION_SECONDS[s.anim];
    actionT.current = dur ? Math.min(1, actionT.current + delta / dur) : 1;
    const strike = dur ? Math.sin(actionT.current * Math.PI) : 0;
    const b = bones.current;
    const model = rig.model;
    const needs = s.anim === "block" || s.anim === "hook";
    if (needs) model.updateMatrixWorld(true);
    const X = tmp.v.set(1, 0, 0);
    if (s.anim === "block") {
      // guarda: antebraços à frente da cara
      rotateInModelSpace(model, b.upperL, X, -1.1, tmp);
      rotateInModelSpace(model, b.upperR, X, -1.1, tmp);
      rotateInModelSpace(model, b.lowerL, X, -1.2, tmp);
      rotateInModelSpace(model, b.lowerR, X, -1.2, tmp);
    } else if (s.anim === "hook") {
      rotateInModelSpace(model, b.spine2, tmp.v.set(0, 1, 0), 0.6 * strike, tmp);
    }

    if (onHead && b.head) {
      model.updateMatrixWorld(true);
      const p = b.head.getWorldPosition(new THREE.Vector3());
      onHead(model.worldToLocal(p));
    }

    // chapéu: segue a cabeça (no chão cai, não se vê)
    const hat = hatRef.current;
    if (hat && b.head) {
      const lying = s.anim === "down" || s.anim === "out";
      hat.visible = !lying;
      if (!lying) {
        model.updateMatrixWorld(true);
        hat.position.copy(model.worldToLocal(b.head.getWorldPosition(tmp.v)));
        hat.position.y += HAT_LIFT;
      }
    }

    // escudo levantado (bidão, tábua): à frente do peito, de pé, em vez de na mão
    if (weaponRef.current && weapon && ITEMS[weapon].shield && s.anim === "block") {
      weaponRef.current.position.set(0.05, weapon === "tabua" ? 0.62 : 0.85, 0.42);
      weaponRef.current.quaternion.setFromEuler(tmp.e.set(-Math.PI / 2, 0, 0));
    } else if (weaponRef.current && b.handR) {
      if (!needs) model.updateMatrixWorld(true);
      const wp = b.handR.getWorldPosition(tmp.v);
      const wq = b.handR.getWorldQuaternion(tmp.q1);
      const invModel = tmp.q2.copy(model.getWorldQuaternion(tmp.q3)).invert();
      weaponRef.current.position.copy(model.worldToLocal(wp));
      weaponRef.current.quaternion.copy(invModel.multiply(wq));
    }
  });

  return (
    <group ref={rootRef} scale={look.build ? [look.build.w, look.build.h, look.build.w] : 1}>
      <primitive object={rig.model} />
      {look.hat && (
        <group ref={hatRef}>
          <HatMesh kind={look.hat.kind} color={look.hat.color} />
        </group>
      )}
      {backItem && <BackItem kind={backItem} />}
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

/** Objecto guardado, preso ao corpo (o boneco olha para +Z: as costas ficam em -Z). Pequeno, fixo, sem ossos. */
function BackItem({ kind }: { kind: WeaponKind }) {
  const big = kind === "catana" || kind === "pau" || kind === "tabua" || kind === "bidao";
  return big ? (
    // às costas, inclinado
    <group position={[0, 1.15, -0.2]} rotation={[0, 0, 0.6]} scale={0.8}>
      <WeaponMesh kind={kind} />
    </group>
  ) : (
    // à cintura, do lado esquerdo
    <group position={[-0.2, 0.95, 0]} rotation={[0, 0, -0.3]} scale={0.6}>
      <WeaponMesh kind={kind} />
    </group>
  );
}

/** Figurantes a mais do que isto da câmara animam a um terço do ritmo (m). */
const LOD_DIST = 22;

/** Altura do topo da cabeça acima do osso Head (m). */
const HAT_LIFT = 0.16;

/** Chapéus simples (de cima, a 12 m, chega a forma e a cor). O boneco olha para +Z. */
function HatMesh({ kind, color }: { kind: HatKind; color: string }) {
  switch (kind) {
    case "bone":
      return (
        <group>
          <mesh position={[0, 0, -0.01]} scale={[1, 0.55, 1.05]}>
            <sphereGeometry args={[0.12, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color={color} roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.005, 0.12]}>
            <boxGeometry args={[0.17, 0.015, 0.11]} />
            <meshStandardMaterial color={color} roughness={0.8} />
          </mesh>
        </group>
      );
    case "chapeu":
      return (
        <group>
          <mesh position={[0, 0.01, 0]}>
            <cylinderGeometry args={[0.24, 0.24, 0.015, 16]} />
            <meshStandardMaterial color={color} roughness={0.95} />
          </mesh>
          <mesh position={[0, 0.06, 0]}>
            <cylinderGeometry args={[0.1, 0.12, 0.1, 12]} />
            <meshStandardMaterial color={color} roughness={0.95} />
          </mesh>
        </group>
      );
    case "gorro":
      return (
        <mesh position={[0, -0.02, -0.01]} scale={[1, 0.85, 1]}>
          <sphereGeometry args={[0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={color} roughness={1} />
        </mesh>
      );
    case "lenco":
      return (
        <group>
          <mesh position={[0, -0.03, -0.005]} scale={[1, 0.5, 1.05]}>
            <sphereGeometry args={[0.122, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color={color} roughness={0.9} />
          </mesh>
          <mesh position={[0, -0.05, -0.13]} rotation={[0.5, 0, 0]}>
            <boxGeometry args={[0.06, 0.02, 0.08]} />
            <meshStandardMaterial color={color} roughness={0.9} />
          </mesh>
        </group>
      );
  }
}

/** Roda um osso `angle` radianos em torno de um eixo no espaço do boneco (independente dos eixos do osso). */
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
