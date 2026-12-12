"use client";

/** Carros do servidor (sedan, SUV, camião e o candongueiro azul e branco), do Car Kit do Kenney (CC0). */
import { useGLTF } from "@react-three/drei";
import { playHorn } from "@/lib/fx";
import { useFrame } from "@react-three/fiber";
import { VEHICLE_SIZE, type VehicleKind, type VehicleState } from "@maka/shared";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { EntityStore } from "@/lib/entityStore";

const URLS: Record<VehicleKind, string> = {
  candongueiro: "/models/vehicles/candongueiro.glb",
  sedan: "/models/vehicles/sedan.glb",
  suv: "/models/vehicles/suv.glb",
  truck: "/models/vehicles/truck.glb",
  police: "/models/vehicles/police.glb",
};
for (const url of Object.values(URLS)) useGLTF.preload(url);

const FALLBACK_COLOR: Record<VehicleKind, string> = {
  candongueiro: "#38bdf8",
  sedan: "#d62828",
  suv: "#2a9d4b",
  truck: "#e8701a",
  police: "#1e3a8a",
};

/**
 * Cada carro tem o seu Suspense: enquanto o modelo descarrega (rede lenta), aparece uma caixa do mesmo tamanho.
 * Um carro nunca pode ficar invisível, porque atropela.
 */
export function Vehicles({ ids, store }: { ids: string[]; store: EntityStore<VehicleState> }) {
  return (
    <>
      {ids.map((id) => {
        const kind = store.data(id)?.kind;
        if (!kind) return null;
        return (
          <Suspense key={id} fallback={<VehicleBox id={id} kind={kind} store={store} />}>
            <Vehicle id={id} kind={kind} store={store} />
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

function Vehicle({ id, kind, store }: { id: string; kind: VehicleKind; store: EntityStore<VehicleState> }) {
  const { scene } = useGLTF(URLS[kind]);
  const ref = useRef<THREE.Group>(null);
  const lastHorn = useRef(0);
  const model = useMemo(() => {
    const model = scene.clone(true);
    // escala o modelo para o tamanho da colisão do servidor (comprimento em Z, frente em +Z)
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const target = VEHICLE_SIZE[kind];
    const sx = target.width / size.x;
    const sz = target.length / size.z;
    model.scale.set(sx, (sx + sz) / 2 * (kind === "candongueiro" ? 1.15 : 1), sz);
    const center = box.getCenter(new THREE.Vector3());
    model.position.set(-center.x * sx, 0, -center.z * sz);
    // um só mesh por carro (o Kenney tem corpo + 4 rodas com o mesmo material): 1 draw call em vez de 5
    model.updateMatrixWorld(true);
    const parts: THREE.BufferGeometry[] = [];
    let material: THREE.Material | null = null;
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      material ??= mesh.material as THREE.Material;
      const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
      parts.push(g.index ? g.toNonIndexed() : g);
    });
    const merged = parts.length > 0 ? mergeGeometries(parts, false) : null;
    for (const g of parts) g.dispose();
    if (!merged || !material) return model;
    return new THREE.Mesh(merged, material);
  }, [scene, kind]);

  useFrame(({ camera }) => {
    const g = ref.current;
    const s = store.sample(id, performance.now(), 1);
    if (!g || !s) return;
    // buzina: o condutor travou por causa de alguém à frente (mais baixo quanto mais longe da câmara)
    if (store.data(id)?.horn && performance.now() - lastHorn.current > 1400) {
      lastHorn.current = performance.now();
      const dist = Math.hypot(camera.position.x - s.x, camera.position.z - s.z);
      if (dist < 40) playHorn(1 - dist / 40);
    }
    g.position.set(s.x, 0, s.z);
    g.rotation.y = s.dir;

  });

  return (
    <group ref={ref}>
      <primitive object={model} />
      {kind === "police" && <LightBar />}
      {/* sombra simples por baixo */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} renderOrder={1}>
        <planeGeometry args={[VEHICLE_SIZE[kind].width * 1.05, VEHICLE_SIZE[kind].length * 1.02]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.3} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Luzes da polícia no tejadilho: vermelho e azul a piscar alternados. */
function LightBar() {
  const red = useRef<THREE.MeshBasicMaterial>(null);
  const blue = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const on = Math.floor(clock.elapsedTime * 5) % 2 === 0;
    red.current?.color.set(on ? "#ff2020" : "#3a0505");
    blue.current?.color.set(on ? "#08143a" : "#2a6bff");
  });
  return (
    <group position={[0, 1.62, -0.2]}>
      <mesh position={[-0.28, 0, 0]}>
        <boxGeometry args={[0.5, 0.14, 0.26]} />
        <meshBasicMaterial ref={red} color="#ff2020" />
      </mesh>
      <mesh position={[0.28, 0, 0]}>
        <boxGeometry args={[0.5, 0.14, 0.26]} />
        <meshBasicMaterial ref={blue} color="#2a6bff" />
      </mesh>
    </group>
  );
}
