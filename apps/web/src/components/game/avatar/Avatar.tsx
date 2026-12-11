"use client";

/**
 * Boneco animado (Quaternius Universal Base Characters + Universal Animation Library, CC0).
 * Os modelos e as animações são preparados por tools/asset-pipeline (build-characters.mjs e build-anims.mjs).
 *
 * A roupa é pintada aqui: o modelo traz uma máscara por vértice (R camisola, G calças, B sapatos, A cabelo),
 * e cada boneco recebe as suas cores (camisola da equipa, roupa dos figurantes, pano da zungueira).
 * O pontapé, a guarda e o gancho não existem na biblioteca: são feitos rodando ossos por cima da animação.
 */
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import type { Anim, WeaponKind } from "@maka/shared";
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
  kick: { name: "Idle_Loop" },
  grab: { name: "Push_Loop" },
  block: { name: "Idle_Loop" },
  hit: { name: "Hit_Chest", once: true, seconds: 0.35 },
  down: { name: "Death01", once: true, seconds: 0.9 },
  out: { name: "Death01", once: true, seconds: 0.9 },
};
/** durações dos golpes (as do servidor estão em ATTACKS e GRAB) */
const ACTION_SECONDS: Partial<Record<AvatarAnim, number>> = { kick: 0.52, hook: 0.42, grab: 0.7 };


/** Roupa pintada por cima da textura, conservando as sombras e os vincos do corpo. */
function dressMaterial(base: THREE.MeshStandardMaterial, look: AvatarLook): THREE.MeshStandardMaterial {
  const m = base.clone();
  // a cor por vértice é a máscara da roupa, não uma cor: lemo-la nós (e o three não a multiplica)
  m.vertexColors = false;
  const u = {
    uShirt: { value: new THREE.Color(look.shirt) },
    uPants: { value: new THREE.Color(look.pants) },
    uShoes: { value: new THREE.Color(look.shoes) },
    uHair: { value: new THREE.Color(look.hair) },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 color;\nvarying vec4 vMask;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMask = color;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec4 vMask;\nuniform vec3 uShirt;\nuniform vec3 uPants;\nuniform vec3 uShoes;\nuniform vec3 uHair;",
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
  {
    float shade = 0.7 + 0.6 * dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    diffuseColor.rgb = mix(diffuseColor.rgb, uShirt * shade, step(0.5, vMask.r));
    diffuseColor.rgb = mix(diffuseColor.rgb, uPants * shade, step(0.5, vMask.g));
    diffuseColor.rgb = mix(diffuseColor.rgb, uShoes * shade, step(0.5, vMask.b));
    diffuseColor.rgb = mix(diffuseColor.rgb, uHair, step(0.5, vMask.a) * 0.92);
  }`,
      );
  };
  m.customProgramCacheKey = () => "maka-dress";
  m.roughness = 0.85;
  m.metalness = 0;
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
}: {
  look: AvatarLook;
  stateRef: React.RefObject<AvatarState | null>;
  /** chamado a cada frame com a posição da cabeça (no espaço do boneco), p.ex. para a bacia da zungueira */
  onHead?: (local: THREE.Vector3) => void;
  weapon?: WeaponKind | null;
}) {
  const { scene } = useGLTF(MODELS[look.sex]);
  const { animations } = useGLTF(ANIMS_URL);

  const rig = useMemo(() => {
    const model = cloneSkinned(scene) as THREE.Group;
    model.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      mesh.frustumCulled = false; // a caixa do bind pose não segue a animação
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mesh.geometry.getAttribute("color")) mesh.material = dressMaterial(mat, look);
      else {
        const c = mat.clone();
        c.roughness = 0.6;
        mesh.material = c;
      }
    });
    const materials: THREE.MeshStandardMaterial[] = [];
    model.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isSkinnedMesh) materials.push(mesh.material as THREE.MeshStandardMaterial);
    });
    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of animations) actions.set(clip.name, mixer.clipAction(clip));
    return { model, mixer, actions, materials };
  }, [scene, animations, look]);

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
  const flashOn = useRef(false);
  const rootRef = useRef<THREE.Group>(null);
  /** materiais deste boneco (para o clarão), guardados no efeito como os ossos */
  const mats = useRef<THREE.MeshStandardMaterial[]>([]);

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
    return () => {
      rig.mixer.stopAllAction();
      rig.model.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (mesh.isSkinnedMesh) (mesh.material as THREE.Material).dispose();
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
    }),
    [],
  );

  useFrame(({ camera }, delta) => {
    const s = stateRef.current;
    const root = rootRef.current;
    if (!s || !root) return;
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
    if (!stopped) rig.mixer.update(Math.min(delta, 0.1));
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
    const needs = s.anim === "kick" || s.anim === "block" || s.anim === "hook";
    if (needs) model.updateMatrixWorld(true);
    const X = tmp.v.set(1, 0, 0);
    if (s.anim === "kick") {
      // curva rápida na ida e retracção limpa (chapa / pontapé de rua)
      const p = actionT.current;
      const snap =
        p < 0.28
          ? Math.sin((p / 0.28) * (Math.PI / 2))
          : Math.max(0, Math.cos(((p - 0.28) / 0.72) * (Math.PI / 2)));
      rotateInModelSpace(model, b.thighR, X, -1.65 * snap, tmp);
      rotateInModelSpace(model, b.calfR, X, 0.2 * snap, tmp);
      rotateInModelSpace(model, b.spine1, X, 0.36 * snap, tmp);
      rotateInModelSpace(model, b.spine2, tmp.v.set(0, 1, 0), -0.45 * snap, tmp);
      rotateInModelSpace(model, b.upperL, X, -0.85 * snap, tmp);
      rotateInModelSpace(model, b.lowerL, X, -1.05 * snap, tmp);
      rotateInModelSpace(model, b.upperR, X, -0.65 * snap, tmp);
      rotateInModelSpace(model, b.lowerR, X, -0.85 * snap, tmp);
    } else if (s.anim === "block") {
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

    if (weaponRef.current && b.handR) {
      if (!needs) model.updateMatrixWorld(true);
      const wp = b.handR.getWorldPosition(tmp.v);
      const wq = b.handR.getWorldQuaternion(tmp.q1);
      const invModel = tmp.q2.copy(model.getWorldQuaternion(tmp.q3)).invert();
      weaponRef.current.position.copy(model.worldToLocal(wp));
      weaponRef.current.quaternion.copy(invModel.multiply(wq));
    }
  });

  return (
    <group ref={rootRef}>
      <primitive object={rig.model} />
      {weapon && (
        <group ref={weaponRef}>
          <group rotation={[Math.PI / 2, 0, 0]} position={[0, -0.04, 0.04]}>
            <WeaponMesh kind={weapon} />
          </group>
        </group>
      )}
    </group>
  );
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
