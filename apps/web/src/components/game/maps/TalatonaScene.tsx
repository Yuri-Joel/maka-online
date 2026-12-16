"use client";

/**
 * Talatona: diorama urbano moderno inspirado nas imagens de referência — prédios de vários andares
 * em coral/creme/tijolo com jardins e trepadeiras nos telhados, viaduto do metro, táxis e sedans Kenney.
 */
import type { MapDef } from "@maka/shared";
import { makeRng } from "@maka/shared";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo } from "react";
import * as THREE from "three";
import { applySeeThrough, seeThroughUniforms } from "@/components/game/bairro/seeThrough";
import {
  blockTexture,
  concreteTexture,
  plasterTexture,
} from "@/components/game/bairro/textures";
import {
  KenneyPropBatch,
  type KenneyPropPlacement,
} from "@/components/game/kenney/KenneyAssets";
import { buildTalatonaGeometry, TALATONA_SUN_DIR } from "./buildTalatona";

export const TALATONA_SKY = "#8da4be";

function worldPlane(w: number, d: number) {
  const g = new THREE.PlaneGeometry(w, d);
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, pos.getX(i), -pos.getY(i));
  }
  return g;
}

function urbanAsphaltTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const r = makeRng(0x54414c);

  g.fillStyle = "#737880";
  g.fillRect(0, 0, 256, 256);

  // Agregado fino urbano e variação suave do alcatrão (sem terra vermelha)
  const tones = ["#676c74", "#7e848d", "#5e636b", "#8a9099"];
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = tones[Math.floor(r() * tones.length)]!;
    g.globalAlpha = 0.14 + r() * 0.22;
    g.beginPath();
    g.arc(r() * 256, r() * 256, 0.7 + r() * 1.4, 0, Math.PI * 2);
    g.fill();
  }

  // Marcas suaves de rodagem de pneus e remendos leves
  g.globalAlpha = 0.12;
  g.fillStyle = "#4d5259";
  for (let i = 0; i < 5; i++) {
    g.fillRect(r() * 200, r() * 200, 28 + r() * 42, 16 + r() * 28);
  }
  g.globalAlpha = 0.08;
  g.fillRect(0, 52, 256, 24);
  g.fillRect(0, 178, 256, 24);
  g.globalAlpha = 1;

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.repeat.set(1 / 8, 1 / 8);
  return t;
}

const URBAN_CARS = [
  "/models/kenney/vehicles/taxi.glb",
  "/models/kenney/vehicles/hatchback-sports.glb",
  "/models/vehicles/sedan.glb",
  "/models/kenney/vehicles/suv-luxury.glb",
  "/models/kenney/vehicles/delivery.glb",
] as const;

function ParkedUrbanVehicle({
  url,
  x,
  z,
  rotY,
  scale = 1.05,
  cheap,
}: {
  url: string;
  x: number;
  z: number;
  rotY: number;
  scale?: number;
  cheap: boolean;
}) {
  const { scene } = useGLTF(url);
  const model = useMemo(() => {
    const c = scene.clone(true);
    if (!cheap) {
      c.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m && "roughness" in m) {
          m.roughness = 0.35;
          m.metalness = 0.25;
        }
      });
    }
    return c;
  }, [scene, cheap]);

  return <primitive object={model} position={[x, 0, z]} rotation={[0, rotY, 0]} scale={[scale, scale, scale]} />;
}

export function TalatonaScene({
  map,
  targetRef,
  cheap = false,
}: {
  map: MapDef;
  cheap?: boolean;
  targetRef?: React.RefObject<{ x: number; z: number } | null>;
}) {
  const geo = useMemo(() => buildTalatonaGeometry(map), [map]);

  useFrame(() => {
    const t = targetRef?.current;
    if (t) seeThroughUniforms.uPlayer.value.set(t.x, 0, t.z);
  });

  const tex = useMemo(
    () => ({
      asphalt: urbanAsphaltTexture(),
      plaster: plasterTexture(),
      concrete: concreteTexture(),
      block: blockTexture(),
    }),
    [],
  );

  const b = map.bounds;
  const W = b.maxX - b.minX;
  const D = b.maxZ - b.minZ;
  const groundGeo = useMemo(() => worldPlane(W + 120, D + 120), [W, D]);
  const plazaGeo = useMemo(
    () => (map.plaza ? worldPlane(map.plaza.width, map.plaza.depth) : null),
    [map.plaza],
  );

  const mats = useMemo(() => {
    const mk = (opts: { map?: THREE.Texture; roughness: number; metalness?: number; flat?: boolean }) =>
      cheap
        ? new THREE.MeshLambertMaterial({
            vertexColors: true,
            map: opts.map,
            flatShading: opts.flat,
          })
        : new THREE.MeshStandardMaterial({
            vertexColors: true,
            map: opts.map,
            roughness: opts.roughness,
            metalness: opts.metalness ?? 0.04,
            flatShading: opts.flat,
          });
    const m = {
      plaster: mk({ map: tex.plaster, roughness: 0.88 }),
      concrete: mk({ map: tex.concrete, roughness: 0.9 }),
      solid: mk({ roughness: 0.8 }),
      glass: mk({ roughness: 0.2, metalness: 0.45 }),
      foliage: mk({ roughness: 0.88, flat: true }),
    };
    for (const mat of Object.values(m)) applySeeThrough(mat);
    return m;
  }, [tex, cheap]);

  useEffect(
    () => () => {
      for (const m of Object.values(mats)) m.dispose();
    },
    [mats],
  );
  useEffect(
    () => () => {
      for (const t of Object.values(tex)) t.dispose();
      for (const g of Object.values(geo)) g?.dispose();
      groundGeo.dispose();
      plazaGeo?.dispose();
    },
    [geo, tex, groundGeo, plazaGeo],
  );

  const props = useMemo(() => buildTalatonaProps(map), [map]);

  const sun = TALATONA_SUN_DIR.clone().multiplyScalar(64);

  return (
    <group>
      <hemisphereLight args={["#cfe2f7", "#7d736a", 0.95]} />
      <directionalLight position={[sun.x, sun.y, sun.z]} intensity={2.15} color="#fff0d6" />
      <directionalLight position={[-sun.x, sun.y * 0.5, -sun.z]} intensity={0.38} color="#bcd4ef" />

      {/* Chão urbano de asfalto cinza ardósia */}
      <mesh geometry={groundGeo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <meshLambertMaterial map={tex.asphalt} color="#ffffff" />
      </mesh>

      {/* Praça central em betão claro */}
      {map.plaza && plazaGeo && (
        <mesh geometry={plazaGeo} rotation={[-Math.PI / 2, 0, 0]} position={[map.plaza.x, 0.045, map.plaza.z]} receiveShadow>
          <meshLambertMaterial map={tex.concrete} color="#e4e0d8" />
        </mesh>
      )}

      {/* Veículos e mobiliário urbano 3D Kenney */}
      <Suspense fallback={null}>
        {map.obstacles
          .filter((o) => o.kind === "candongueiro")
          .map((o) => (
            <ParkedUrbanVehicle
              key={o.id}
              url={URBAN_CARS[0]}
              x={o.x}
              z={o.z}
              rotY={o.depth >= o.width ? 0 : Math.PI / 2}
              scale={1.15}
              cheap={cheap}
            />
          ))}

        <KenneyPropBatch url={URBAN_CARS[0]} items={props.taxis} roughness={0.35} metalness={0.25} cheap={cheap} />
        <KenneyPropBatch url={URBAN_CARS[1]} items={props.hatchbacks} roughness={0.35} metalness={0.25} cheap={cheap} />
        <KenneyPropBatch url={URBAN_CARS[2]} items={props.sedans} roughness={0.35} metalness={0.25} cheap={cheap} />
        <KenneyPropBatch url={URBAN_CARS[3]} items={props.suvs} roughness={0.35} metalness={0.25} cheap={cheap} />
        <KenneyPropBatch url={URBAN_CARS[4]} items={props.vans} roughness={0.4} metalness={0.2} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/buildings-industrial/shipping-container-a.glb" items={props.containers} roughness={0.7} metalness={0.35} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/roads/light-curved.glb" items={props.streetLights} roughness={0.45} metalness={0.45} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/roads/traffic-light.glb" items={props.trafficLights} roughness={0.45} metalness={0.4} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/roads/construction-cone.glb" items={props.cones} roughness={0.65} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/roads/construction-barrier.glb" items={props.barriers} roughness={0.75} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/roads/dumpster.glb" items={props.dumpsters} roughness={0.65} metalness={0.3} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/props/box.glb" items={props.crates} roughness={0.85} cheap={cheap} />
      </Suspense>

      {geo.plaster && <mesh geometry={geo.plaster} material={mats.plaster} />}
      {geo.concrete && <mesh geometry={geo.concrete} material={mats.concrete} />}
      {geo.solid && <mesh geometry={geo.solid} material={mats.solid} />}
      {geo.glass && <mesh geometry={geo.glass} material={mats.glass} />}
      {geo.foliage && <mesh geometry={geo.foliage} material={mats.foliage} />}
      {geo.shadows && (
        <mesh geometry={geo.shadows} renderOrder={1}>
          <meshBasicMaterial color="#0f172a" transparent opacity={0.26} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

function buildTalatonaProps(map: MapDef) {
  const taxis: KenneyPropPlacement[] = [];
  const hatchbacks: KenneyPropPlacement[] = [];
  const sedans: KenneyPropPlacement[] = [];
  const suvs: KenneyPropPlacement[] = [];
  const vans: KenneyPropPlacement[] = [];
  const containers: KenneyPropPlacement[] = [];
  const streetLights: KenneyPropPlacement[] = [];
  const trafficLights: KenneyPropPlacement[] = [];
  const cones: KenneyPropPlacement[] = [];
  const barriers: KenneyPropPlacement[] = [];
  const dumpsters: KenneyPropPlacement[] = [];
  const crates: KenneyPropPlacement[] = [];

  const blocked = (x: number, z: number, r = 0.8) =>
    map.obstacles.some((o) => Math.abs(o.x - x) * 2 < o.width + r * 2 && Math.abs(o.z - z) * 2 < o.depth + r * 2) ||
    map.lanes.some((l) => {
      const horiz = Math.abs(l.to.z - l.from.z) < 0.01;
      return horiz ? Math.abs(z - l.from.z) < 2.2 : Math.abs(x - l.from.x) < 2.2;
    }) ||
    map.spawnPoints.some((sp) => Math.hypot(sp.x - x, sp.z - z) < r + 1.2);

  // Candeeiros e semáforos nas bermas
  for (let x = -42; x <= 42; x += 14) {
    if (!blocked(x, 23.2, 0.5)) streetLights.push({ x, z: 23.2, rotY: 0, targetHeight: 4.8 });
    if (!blocked(x + 7, 32.8, 0.5)) streetLights.push({ x: x + 7, z: 32.8, rotY: Math.PI, targetHeight: 4.8 });
  }
  for (const x of [-18, 2, 17]) {
    if (!blocked(x, -11.4, 0.5)) streetLights.push({ x, z: -11.4, rotY: Math.PI, targetHeight: 4.5 });
    if (!blocked(x, 14.2, 0.5)) streetLights.push({ x, z: 14.2, rotY: 0, targetHeight: 4.5 });
  }
  if (!blocked(26.8, 23.2, 0.4)) trafficLights.push({ x: 26.8, z: 23.2, rotY: -Math.PI / 2, targetHeight: 4.5 });
  if (!blocked(35.2, 32.8, 0.4)) trafficLights.push({ x: 35.2, z: 32.8, rotY: Math.PI / 2, targetHeight: 4.5 });

  // Círculo de cones laranja numa obra na rua (Imagem 2)
  const coneCenter = { x: 10, z: 11 };
  if (!blocked(coneCenter.x, coneCenter.z, 1.4)) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      cones.push({
        x: coneCenter.x + Math.cos(a) * 0.95,
        z: coneCenter.z + Math.sin(a) * 0.95,
        targetHeight: 0.72,
      });
    }
  }

  // Carros estacionados nas bermas (táxis amarelos, sedans, hatchbacks, SUVs, carrinhas)
  const spots: Array<{ x: number; z: number; rotY: number; kind: "taxi" | "hatch" | "sedan" | "suv" | "van" }> = [
    { x: -12, z: 23.0, rotY: Math.PI / 2, kind: "taxi" },
    { x: 11, z: 23.0, rotY: -Math.PI / 2, kind: "van" },
    { x: -24, z: -5.2, rotY: Math.PI / 2, kind: "hatch" },
    { x: 9, z: -5.2, rotY: Math.PI / 2, kind: "taxi" },
    { x: 22, z: -5.2, rotY: -Math.PI / 2, kind: "sedan" },
    { x: -28, z: 14.0, rotY: Math.PI / 2, kind: "suv" },
    { x: 22, z: 14.0, rotY: -Math.PI / 2, kind: "taxi" },
    { x: -26, z: 33.2, rotY: -Math.PI / 2, kind: "hatch" },
    { x: 12, z: 33.2, rotY: Math.PI / 2, kind: "suv" },
  ];
  for (const s of spots) {
    if (blocked(s.x, s.z, 1.5)) continue;
    const item = { x: s.x, z: s.z, rotY: s.rotY, targetHeight: s.kind === "van" ? 2.1 : 1.55 };
    if (s.kind === "taxi") taxis.push(item);
    else if (s.kind === "hatch") hatchbacks.push(item);
    else if (s.kind === "sedan") sedans.push(item);
    else if (s.kind === "suv") suvs.push(item);
    else vans.push(item);
  }

  // Contentor e contentores de lixo nas bordas (Imagem 2)
  if (!blocked(40, 20, 1.6)) containers.push({ x: 40, z: 20, rotY: Math.PI / 2, targetHeight: 2.6 });
  if (!blocked(-43, 21, 1.2)) dumpsters.push({ x: -43, z: 21, rotY: 0, targetHeight: 1.25 });
  if (!blocked(25, -12, 1.2)) dumpsters.push({ x: 25, z: -12, rotY: Math.PI / 2, targetHeight: 1.25 });

  const r = makeRng(0x7a1a99);
  for (let i = 0; i < 6; i++) {
    const cx = -32 + r() * 64;
    const cz = -22 + r() * 40;
    if (!blocked(cx, cz, 0.7)) crates.push({ x: cx, z: cz, rotY: r() * Math.PI, targetHeight: 0.75 });
  }
  if (!blocked(-20, 32.6, 0.7)) barriers.push({ x: -20, z: 32.6, rotY: 0, targetHeight: 0.95 });

  return {
    taxis,
    hatchbacks,
    sedans,
    suvs,
    vans,
    containers,
    streetLights,
    trafficLights,
    cones,
    barriers,
    dumpsters,
    crates,
  };
}
