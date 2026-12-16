"use client";

/**
 * Carros e trânsito do servidor (candongueiro azul e branco, táxis, sedans, SUVs, camiões de entregas/lixo e polícia)
 * usando modelos do Car Kit do Kenney (CC0), ajustados exactamente à caixa de colisão do servidor.
 */
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { VEHICLE_SIZE, type VehicleKind, type VehicleState } from "@maka/shared";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { EntityStore } from "@/lib/entityStore";
import {
  POLICE_DRIVE_MS,
  getPoliceArrival,
  playHorn,
  registerPoliceArrival,
  updatePoliceArrivalDir,
} from "@/lib/fx";

const VARIANT_URLS: Record<VehicleKind, readonly string[]> = {
  candongueiro: ["/models/vehicles/candongueiro.glb"],
  police: ["/models/vehicles/police.glb"],
  sedan: [
    "/models/vehicles/sedan.glb",
    "/models/kenney/vehicles/taxi.glb",
    "/models/kenney/vehicles/hatchback-sports.glb",
  ],
  suv: ["/models/vehicles/suv.glb", "/models/kenney/vehicles/suv-luxury.glb"],
  truck: [
    "/models/vehicles/truck.glb",
    "/models/kenney/vehicles/delivery.glb",
    "/models/kenney/vehicles/garbage-truck.glb",
  ],
};

for (const list of Object.values(VARIANT_URLS)) {
  for (const url of list) useGLTF.preload(url);
}

const FALLBACK_COLOR: Record<VehicleKind, string> = {
  candongueiro: "#0057B8",
  sedan: "#9f362c",
  suv: "#3a5a40",
  truck: "#b86b2b",
  police: "#172554",
};

function hashId(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

function vehicleUrl(kind: VehicleKind, id: string): string {
  const list = VARIANT_URLS[kind];
  return list[hashId(id) % list.length]!;
}

/**
 * Cada carro tem o seu Suspense: enquanto o modelo descarrega, aparece uma caixa do mesmo tamanho.
 */
export function Vehicles({
  ids,
  store,
  cheap = false,
}: {
  ids: string[];
  store: EntityStore<VehicleState>;
  cheap?: boolean;
}) {
  return (
    <>
      {ids.map((id) => {
        const kind = store.data(id)?.kind;
        if (!kind) return null;
        return (
          <Suspense key={id} fallback={<VehicleBox id={id} kind={kind} store={store} />}>
            <Vehicle id={id} kind={kind} store={store} cheap={cheap} />
          </Suspense>
        );
      })}
    </>
  );
}

function VehicleBox({ id, kind, store }: { id: string; kind: VehicleKind; store: EntityStore<VehicleState> }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const s = store.sample(id, performance.now(), 1);
    if (!ref.current || !s) return;
    ref.current.position.set(s.x, 0, s.z);
    ref.current.rotation.y = s.dir;
  });
  const size = VEHICLE_SIZE[kind];
  return (
    <group ref={ref}>
      <mesh position={[0, 0.75, 0]}>
        <boxGeometry args={[size.width, 1.1, size.length]} />
        <meshLambertMaterial color={FALLBACK_COLOR[kind]} />
      </mesh>
    </group>
  );
}

function Vehicle({
  id,
  kind,
  store,
  cheap = false,
}: {
  id: string;
  kind: VehicleKind;
  store: EntityStore<VehicleState>;
  cheap?: boolean;
}) {
  const url = vehicleUrl(kind, id);
  const { scene } = useGLTF(url);
  const ref = useRef<THREE.Group>(null);
  const lastHorn = useRef(0);
  const arrivedInit = useRef(false);
  const leftDoorRef = useRef<THREE.Group>(null);
  const rightDoorRef = useRef<THREE.Group>(null);
  const brakeLightL = useRef<THREE.MeshBasicMaterial>(null);
  const brakeLightR = useRef<THREE.MeshBasicMaterial>(null);
  const backupCarRef = useRef<THREE.Group>(null);
  const backupLeftDoor = useRef<THREE.Group>(null);
  const backupRightDoor = useRef<THREE.Group>(null);

  const built = useMemo(() => {
    const clone = scene.clone(true);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const target = VEHICLE_SIZE[kind];

    const sx = target.width / Math.max(0.1, size.x);
    const sz = target.length / Math.max(0.1, size.z);
    const sy = ((sx + sz) / 2) * (kind === "candongueiro" ? 1.15 : 1);

    clone.scale.set(sx, sy, sz);
    clone.position.set(-center.x * sx, -box.min.y * sy, -center.z * sz);
    clone.updateMatrixWorld(true);

    const parts: THREE.BufferGeometry[] = [];
    let srcMat: THREE.Material | null = null;
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      srcMat ??= Array.isArray(mesh.material) ? mesh.material[0]! : (mesh.material as THREE.Material);
      const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      for (const name of Object.keys(g.attributes)) {
        if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
      }
      if (!g.getAttribute("normal")) g.computeVertexNormals();
      parts.push(g.index ? g.toNonIndexed() : g);
    });

    const merged = parts.length > 0 ? mergeGeometries(parts, false) : null;
    for (const g of parts) g.dispose();
    if (!merged || !srcMat) return null;

    merged.computeBoundingSphere();
    const std = srcMat as THREE.MeshStandardMaterial;
    const mat = cheap
      ? new THREE.MeshLambertMaterial({ map: std.map ?? null, color: std.color ?? "#ffffff" })
      : new THREE.MeshStandardMaterial({
          map: std.map ?? null,
          color: std.color ?? "#ffffff",
          roughness: 0.36,
          metalness: 0.24,
        });

    return { geometry: merged, material: mat, height: size.y * sy };
  }, [scene, kind, cheap]);

  useEffect(
    () => () => {
      built?.geometry.dispose();
      built?.material.dispose();
    },
    [built],
  );

  useFrame(({ camera }) => {
    const g = ref.current;
    const now = performance.now();
    const s = store.sample(id, now, 1);
    if (!g || !s) return;
    if (store.data(id)?.horn && now - lastHorn.current > 1400) {
      lastHorn.current = now;
      const dist = Math.hypot(camera.position.x - s.x, camera.position.z - s.z);
      if (dist < 40) playHorn(1 - dist / 40);
    }

    if (kind === "police") {
      if (!arrivedInit.current) {
        arrivedInit.current = true;
        if (getPoliceArrival()) updatePoliceArrivalDir(s.x, s.z, s.dir);
        else registerPoliceArrival({ x: s.x, z: s.z, dir: s.dir, count: 2 });
      }
      const arr = getPoliceArrival();
      const speed = store.data(id)?.speed ?? 0;
      if (arr && speed < 0.5) {
        const elapsed = now - arr.t0;
        if (elapsed < POLICE_DRIVE_MS) {
          const p = Math.max(0, Math.min(1, elapsed / POLICE_DRIVE_MS));
          const ease = 1 - Math.pow(1 - p, 3);
          const back = (1 - ease) * 15;
          g.position.set(s.x - Math.sin(s.dir) * back, 0, s.z - Math.cos(s.dir) * back);
          g.rotation.x = p > 0.65 ? Math.sin(((p - 0.65) / 0.35) * Math.PI) * 0.08 : 0;
          const braking = p > 0.55;
          brakeLightL.current?.color.set(braking ? "#ff1e1e" : "#dc2626");
          brakeLightR.current?.color.set(braking ? "#ff1e1e" : "#dc2626");
        } else {
          g.position.set(s.x, 0, s.z);
          g.rotation.x = 0;
          brakeLightL.current?.color.set("#dc2626");
          brakeLightR.current?.color.set("#dc2626");
        }

        const doorElapsed = elapsed - POLICE_DRIVE_MS;
        let doorAngle = 0;
        if (doorElapsed >= 0 && doorElapsed < 1400) {
          doorAngle = doorElapsed < 1100 ? Math.min(1, doorElapsed / 220) * 0.95 : Math.max(0, 1 - (doorElapsed - 1100) / 300) * 0.95;
        }
        if (leftDoorRef.current) leftDoorRef.current.rotation.y = doorAngle;
        if (rightDoorRef.current) rightDoorRef.current.rotation.y = -doorAngle;

        if (backupCarRef.current) {
          const showBackup = arr.count >= 4;
          backupCarRef.current.visible = showBackup;
          if (showBackup) {
            const pB = Math.max(0, Math.min(1, Math.max(0, elapsed - 180) / POLICE_DRIVE_MS));
            const easeB = 1 - Math.pow(1 - pB, 3);
            backupCarRef.current.position.set(-1.4, 0, -5.6 - (1 - easeB) * 6);
            if (backupLeftDoor.current) backupLeftDoor.current.rotation.y = doorAngle;
            if (backupRightDoor.current) backupRightDoor.current.rotation.y = -doorAngle;
          }
        }
      } else {
        g.position.set(s.x, 0, s.z);
        g.rotation.x = 0;
        if (leftDoorRef.current) leftDoorRef.current.rotation.y = 0;
        if (rightDoorRef.current) rightDoorRef.current.rotation.y = 0;
        if (backupCarRef.current) backupCarRef.current.visible = false;
      }
      g.rotation.y = s.dir;
      return;
    }

    g.position.set(s.x, 0, s.z);
    g.rotation.y = s.dir;
  });

  const target = VEHICLE_SIZE[kind];
  const halfW = target.width * 0.34;
  const halfL = target.length * 0.49;

  return (
    <group ref={ref}>
      {built && <mesh geometry={built.geometry} material={built.material} />}
      {kind === "police" && (
        <>
          <LightBar y={(built?.height ?? 1.55) + 0.05} />
          <PoliceDoor refObj={leftDoorRef} side="left" x={-target.width * 0.48} />
          <PoliceDoor refObj={rightDoorRef} side="right" x={target.width * 0.48} />
          {built && (
            <group ref={backupCarRef} visible={false} position={[-1.4, 0, -5.6]}>
              <mesh geometry={built.geometry} material={built.material} />
              <LightBar y={(built?.height ?? 1.55) + 0.05} />
              <PoliceDoor refObj={backupLeftDoor} side="left" x={-target.width * 0.48} />
              <PoliceDoor refObj={backupRightDoor} side="right" x={target.width * 0.48} />
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} renderOrder={1}>
                <planeGeometry args={[target.width * 1.12, target.length * 1.06]} />
                <meshBasicMaterial color="#090706" transparent opacity={0.38} depthWrite={false} />
              </mesh>
            </group>
          )}
        </>
      )}
      {/* Faróis frontais (+Z) e luzes traseiras (-Z) */}
      <mesh position={[-halfW, 0.56, halfL]}>
        <boxGeometry args={[0.22, 0.12, 0.04]} />
        <meshBasicMaterial color="#fef0c7" />
      </mesh>
      <mesh position={[halfW, 0.56, halfL]}>
        <boxGeometry args={[0.22, 0.12, 0.04]} />
        <meshBasicMaterial color="#fef0c7" />
      </mesh>
      <mesh position={[-halfW, 0.58, -halfL]}>
        <boxGeometry args={[0.2, 0.1, 0.04]} />
        <meshBasicMaterial ref={brakeLightL} color="#dc2626" />
      </mesh>
      <mesh position={[halfW, 0.58, -halfL]}>
        <boxGeometry args={[0.2, 0.1, 0.04]} />
        <meshBasicMaterial ref={brakeLightR} color="#dc2626" />
      </mesh>
      {/* Sombra de contacto realista */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} renderOrder={1}>
        <planeGeometry args={[target.width * 1.12, target.length * 1.06]} />
        <meshBasicMaterial color="#090706" transparent opacity={0.38} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Porta lateral do carro-patrulha articulada na coluna dianteira. */
function PoliceDoor({
  refObj,
  side,
  x,
}: {
  refObj: React.RefObject<THREE.Group | null>;
  side: "left" | "right";
  x: number;
}) {
  const dir = side === "left" ? -1 : 1;
  return (
    <group ref={refObj} position={[x, 0.62, 0.42]}>
      <mesh position={[dir * 0.04, 0, -0.45]}>
        <boxGeometry args={[0.08, 0.56, 0.9]} />
        <meshLambertMaterial color="#14294D" />
      </mesh>
      <mesh position={[dir * 0.045, 0.04, -0.45]}>
        <boxGeometry args={[0.09, 0.14, 0.86]} />
        <meshBasicMaterial color="#f8fafc" />
      </mesh>
    </group>
  );
}

/** Luzes da polícia no tejadilho: vermelho e azul a piscar alternados. */
function LightBar({ y = 1.62 }: { y?: number }) {
  const red = useRef<THREE.MeshBasicMaterial>(null);
  const blue = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const on = Math.floor(clock.elapsedTime * 5) % 2 === 0;
    red.current?.color.set(on ? "#ef4444" : "#3a0505");
    blue.current?.color.set(on ? "#08143a" : "#3b82f6");
  });
  return (
    <group position={[0, y, -0.2]}>
      <mesh position={[-0.28, 0, 0]}>
        <boxGeometry args={[0.5, 0.14, 0.26]} />
        <meshBasicMaterial ref={red} color="#ef4444" />
      </mesh>
      <mesh position={[0.28, 0, 0]}>
        <boxGeometry args={[0.5, 0.14, 0.26]} />
        <meshBasicMaterial ref={blue} color="#3b82f6" />
      </mesh>
    </group>
  );
}
