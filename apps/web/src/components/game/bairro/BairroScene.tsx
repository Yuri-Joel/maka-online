"use client";

/**
 * O bairro (mapa "bairro" do @maka/shared): chão de terra vermelha, ruas de terra batida, avenida de asfalto,
 * poças de lama, casas de bloco/zinco combinadas com edifícios 3D Kenney, quiosques, praça e mobiliário urbano.
 * A colisão é a do servidor (obstáculos do MapDef); aqui só se desenha.
 */
import type { MapDef, Obstacle, Rect } from "@maka/shared";
import { makeRng } from "@maka/shared";
import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  KenneyFittedModel,
  KenneyPropBatch,
  type KenneyPropPlacement,
} from "@/components/game/kenney/KenneyAssets";
import { buildBairroGeometry, SUN_DIR } from "./buildBairro";
import { applySeeThrough, seeThroughUniforms } from "./seeThrough";
import { BurningTires } from "./BurningTires";
import {
  asphaltTexture,
  blockTexture,
  concreteTexture,
  dirtTexture,
  plasterTexture,
  streetDirtTexture,
  zincTexture,
} from "./textures";

export const BAIRRO_SKY = "#bdd4e4";

/** Carrinha "van" do Car Kit do Kenney (CC0), pintada de candongueiro: 1,5 (X) × 1,35 (Y) × 2,75 (Z), frente em +Z. */
const VAN_URL = "/models/vehicles/candongueiro.glb";

const SUBURBAN_HOUSES = [
  "/models/kenney/buildings-suburban/building-type-a.glb",
  "/models/kenney/buildings-suburban/building-type-b.glb",
  "/models/kenney/buildings-suburban/building-type-d.glb",
  "/models/kenney/buildings-suburban/building-type-f.glb",
  "/models/kenney/buildings-suburban/building-type-j.glb",
] as const;

const INDUSTRIAL_HOUSES = [
  "/models/kenney/buildings-industrial/building-a.glb",
  "/models/kenney/buildings-industrial/building-b.glb",
  "/models/kenney/buildings-industrial/building-f.glb",
] as const;

const HOUSE_TINTS = ["#efe4d4", "#e4d2be", "#d8e0e6", "#eadac0", "#e6c7b4", "#ffffff"] as const;

function hashStr(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

function frontToRotY(front: "n" | "s" | "e" | "w" | undefined): number {
  if (front === "n") return Math.PI;
  if (front === "e") return Math.PI / 2;
  if (front === "w") return -Math.PI / 2;
  return 0;
}

function ParkedVan({
  x,
  z,
  width,
  depth,
  cheap,
}: {
  x: number;
  z: number;
  width: number;
  depth: number;
  cheap: boolean;
}) {
  const { scene } = useGLTF(VAN_URL);
  const model = useMemo(() => {
    const c = scene.clone(true);
    if (!cheap) {
      c.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m && "roughness" in m) {
          m.roughness = 0.38;
          m.metalness = 0.22;
        }
      });
    }
    return c;
  }, [scene, cheap]);
  const long = depth >= width;
  return (
    <primitive
      object={model}
      position={[x, 0, z]}
      rotation={[0, long ? 0 : Math.PI / 2, 0]}
      scale={long ? [width / 1.5, 1.15, depth / 2.75] : [depth / 1.5, 1.15, width / 2.75]}
    />
  );
}

export function BairroScene({
  map,
  targetRef,
  cheap = false,
}: {
  map: MapDef;
  /** telemóvel ou gráficos baixos: sem luzes pontuais e materiais Lambert */
  cheap?: boolean;
  /** jogador local: as casas à frente dele ficam transparentes */
  targetRef?: React.RefObject<{ x: number; z: number } | null>;
}) {
  // Seleccionar deterministicamente ~28% das casas maiores para usar edifícios 3D Kenney
  const { kenneyHouses, skipIds } = useMemo(() => {
    const list: Array<{
      obs: Obstacle;
      url: string;
      rotY: number;
      tint: string;
      height: number;
    }> = [];
    const skip = new Set<string>();
    for (const o of map.obstacles) {
      if (o.kind !== "house") continue;
      if (o.width < 3.4 || o.depth < 3.4) continue;
      const h = hashStr(o.id);
      if (h % 3 !== 0) continue;
      skip.add(o.id);
      const isCommercial = o.z > 14 || (o.look?.height ?? 2.8) > 4.5;
      const url = isCommercial
        ? INDUSTRIAL_HOUSES[h % INDUSTRIAL_HOUSES.length]!
        : SUBURBAN_HOUSES[h % SUBURBAN_HOUSES.length]!;
      const rawH = o.look?.height ?? 3.1;
      const height = isCommercial ? Math.max(3.6, rawH) : Math.max(3.1, rawH + 0.55);
      list.push({
        obs: o,
        url,
        rotY: frontToRotY(o.look?.front),
        tint: HOUSE_TINTS[(h >> 3) % HOUSE_TINTS.length]!,
        height,
      });
    }
    return { kenneyHouses: list, skipIds: skip };
  }, [map]);

  const geo = useMemo(() => buildBairroGeometry(map, skipIds), [map, skipIds]);

  useFrame(() => {
    const t = targetRef?.current;
    if (t) seeThroughUniforms.uPlayer.value.set(t.x, 0, t.z);
  });

  const tex = useMemo(
    () => ({
      dirt: dirtTexture(),
      street: streetDirtTexture(),
      asphalt: asphaltTexture(),
      plaster: plasterTexture(),
      block: blockTexture(),
      zinc: zincTexture(),
      concrete: concreteTexture(),
    }),
    [],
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
            metalness: opts.metalness ?? 0.02,
            flatShading: opts.flat,
          });
    const m = {
      plaster: mk({ map: tex.plaster, roughness: 0.9 }),
      block: mk({ map: tex.block, roughness: 0.95 }),
      zinc: mk({ map: tex.zinc, roughness: 0.52, metalness: 0.45 }),
      solid: mk({ roughness: 0.85 }),
      foliage: mk({ roughness: 0.88, flat: true }),
      wires: new THREE.LineBasicMaterial({ color: "#1c1917" }),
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
    },
    [geo, tex],
  );

  // Mobiliário urbano e adereços Kenney espalhados sem invadir becos nem faixas de rodagem
  const propsLayout = useMemo(() => buildBairroKenneyProps(map), [map]);

  const b = map.bounds;
  const W = b.maxX - b.minX;
  const D = b.maxZ - b.minZ;
  const sun = SUN_DIR.clone().multiplyScalar(60);

  return (
    <group>
      <hemisphereLight args={["#dbe9f4", "#8c4a2b", 0.98]} />
      <directionalLight position={[sun.x, sun.y, sun.z]} intensity={1.95} color="#ffebd2" />

      {/* Chão de terra vermelha */}
      <Ground w={W + 120} d={D + 120} y={0} tex={tex.dirt} color="#ffffff" cheap={cheap} />

      {/* Ruas de terra batida e avenida de asfalto */}
      <Streets map={map} dirt={tex.street} asphalt={tex.asphalt} cheap={cheap} />
      {map.streets
        .filter((s) => s.surface === "asphalt" && s.width >= s.depth)
        .map((s, i) => (
          <AvenueMarks key={i} x={s.x} z={s.z} w={s.width + 70} d={s.depth} concrete={tex.concrete} />
        ))}

      {map.plaza && (
        <Ground
          x={map.plaza.x}
          z={map.plaza.z}
          w={map.plaza.width}
          d={map.plaza.depth}
          y={0.025}
          tex={tex.concrete}
          color="#d2c3b0"
          cheap={cheap}
        />
      )}

      <MudField mud={map.mud} />

      <BurningTires lights={!cheap} />

      {/* Candongueiro avariado na praça + casas/edifícios 3D Kenney */}
      <Suspense fallback={null}>
        {map.obstacles
          .filter((o) => o.kind === "candongueiro")
          .map((o) => (
            <ParkedVan key={o.id} x={o.x} z={o.z} width={o.width} depth={o.depth} cheap={cheap} />
          ))}

        {kenneyHouses.map(({ obs, url, rotY, tint, height }) => (
          <KenneyFittedModel
            key={obs.id}
            url={url}
            position={[obs.x, 0, obs.z]}
            width={obs.width}
            height={height}
            depth={obs.depth}
            rotY={rotY}
            tint={tint}
            roughness={0.82}
            cheap={cheap}
            seeThrough
          />
        ))}

        {/* Postes de iluminação, semáforos, sinais, cones, caixotes e árvores Kenney */}
        <KenneyPropBatch url="/models/kenney/roads/light-curved.glb" items={propsLayout.streetLights} roughness={0.5} metalness={0.45} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/roads/traffic-light.glb" items={propsLayout.trafficLights} roughness={0.45} metalness={0.4} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/roads/road-sign-stop.glb" items={propsLayout.stopSigns} roughness={0.55} metalness={0.3} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/roads/road-sign-warning.glb" items={propsLayout.warnSigns} roughness={0.55} metalness={0.3} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/roads/construction-cone.glb" items={propsLayout.cones} roughness={0.65} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/roads/construction-barrier.glb" items={propsLayout.barriers} roughness={0.75} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/roads/dumpster.glb" items={propsLayout.dumpsters} roughness={0.65} metalness={0.3} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/props/barrel.glb" items={propsLayout.barrels} roughness={0.6} metalness={0.35} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/props/box.glb" items={propsLayout.crates} roughness={0.85} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/props/tent-canvas.glb" items={propsLayout.tents} roughness={0.88} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/vehicles/debris-tire.glb" items={propsLayout.tires} roughness={0.88} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/buildings-suburban/tree-large.glb" items={propsLayout.trees} roughness={0.88} cheap={cheap} />
      </Suspense>

      {/* Casas de reboco/bloco/zinco restantes */}
      {geo.plaster && <mesh geometry={geo.plaster} material={mats.plaster} />}
      {geo.block && <mesh geometry={geo.block} material={mats.block} />}
      {geo.zinc && <mesh geometry={geo.zinc} material={mats.zinc} />}
      {geo.solid && <mesh geometry={geo.solid} material={mats.solid} />}
      {geo.foliage && <mesh geometry={geo.foliage} material={mats.foliage} />}
      {geo.shadows && (
        <mesh geometry={geo.shadows} renderOrder={1}>
          <meshBasicMaterial color="#1f0e06" transparent opacity={0.24} depthWrite={false} />
        </mesh>
      )}
      <lineSegments geometry={geo.wires} material={mats.wires} />
    </group>
  );
}

function buildBairroKenneyProps(map: MapDef) {
  const streetLights: KenneyPropPlacement[] = [];
  const trafficLights: KenneyPropPlacement[] = [];
  const stopSigns: KenneyPropPlacement[] = [];
  const warnSigns: KenneyPropPlacement[] = [];
  const cones: KenneyPropPlacement[] = [];
  const barriers: KenneyPropPlacement[] = [];
  const dumpsters: KenneyPropPlacement[] = [];
  const barrels: KenneyPropPlacement[] = [];
  const crates: KenneyPropPlacement[] = [];
  const tents: KenneyPropPlacement[] = [];
  const tires: KenneyPropPlacement[] = [];
  const trees: KenneyPropPlacement[] = [];

  const blocked = (x: number, z: number, r = 0.7) =>
    map.obstacles.some((o) => Math.abs(o.x - x) * 2 < o.width + r * 2 && Math.abs(o.z - z) * 2 < o.depth + r * 2) ||
    map.lanes.some((l) => {
      const horiz = Math.abs(l.to.z - l.from.z) < 0.01;
      return horiz ? Math.abs(z - l.from.z) < 2.2 : Math.abs(x - l.from.x) < 2.2;
    });

  // 1. Iluminação e sinais ao longo da avenida de asfalto (z = 28, largura = 9 → bermas em 23.2 e 32.8)
  for (let x = -42; x <= 42; x += 14) {
    if (!blocked(x, 23.1, 0.5)) streetLights.push({ x, z: 23.1, rotY: 0, targetHeight: 4.8 });
    if (!blocked(x + 7, 32.9, 0.5)) streetLights.push({ x: x + 7, z: 32.9, rotY: Math.PI, targetHeight: 4.8 });
  }

  // Semáforos e sinais no cruzamento da avenida (z=28) com a estrada de terra (x=31)
  if (!blocked(26.8, 23.2, 0.4)) trafficLights.push({ x: 26.8, z: 23.2, rotY: -Math.PI / 2, targetHeight: 4.4 });
  if (!blocked(35.2, 32.8, 0.4)) trafficLights.push({ x: 35.2, z: 32.8, rotY: Math.PI / 2, targetHeight: 4.4 });
  if (!blocked(26.6, 32.7, 0.4)) stopSigns.push({ x: 26.6, z: 32.7, rotY: Math.PI, targetHeight: 2.5 });
  if (!blocked(-15.8, 23.2, 0.4)) warnSigns.push({ x: -15.8, z: 23.2, rotY: 0, targetHeight: 2.5 });

  // Cones e barreiras junto às bermas da estrada de terra e cruzamentos
  for (const [cx, cz] of [
    [-21, 23.5],
    [-19.8, 23.5],
    [14.2, 23.5],
    [35.0, 14.5],
    [27.0, -3.5],
  ] as const) {
    if (!blocked(cx, cz, 0.4)) cones.push({ x: cx, z: cz, targetHeight: 0.72 });
  }
  for (const [bx, bz, rot] of [
    [-20.4, 32.6, 0],
    [13.8, 32.6, 0],
    [27.2, -13.5, Math.PI / 2],
  ] as const) {
    if (!blocked(bx, bz, 0.6)) barriers.push({ x: bx, z: bz, rotY: rot, targetHeight: 0.95 });
  }

  // 2. Praça e quiosques: tenda, caixotes, barris e árvores
  if (map.plaza) {
    const p = map.plaza;
    if (!blocked(p.x - 4.8, p.z - 4.5, 1.1)) {
      tents.push({ x: p.x - 4.8, z: p.z - 4.5, rotY: 0.2, targetHeight: 2.35, tint: "#d9b48a" });
    }
    if (!blocked(p.x - 5.2, p.z + 4.4, 0.6)) trees.push({ x: p.x - 5.2, z: p.z + 4.4, targetHeight: 4.4 });
    if (!blocked(p.x + 5.2, p.z - 4.6, 0.6)) trees.push({ x: p.x + 5.2, z: p.z - 4.6, targetHeight: 4.1 });
  }

  for (const k of map.obstacles.filter((o) => o.kind === "kiosk")) {
    const bx = k.x + k.width / 2 + 0.55;
    const bz = k.z;
    if (!blocked(bx, bz, 0.45)) barrels.push({ x: bx, z: bz, targetHeight: 0.92 });
    const cx = k.x - k.width / 2 - 0.55;
    if (!blocked(cx, bz, 0.45)) crates.push({ x: cx, z: bz, rotY: 0.35, targetHeight: 0.68 });
  }

  // 3. Contentores de lixo, barris e pneus junto às bermas largas
  const corners: Array<[number, number, number]> = [
    [-41, -30, 0],
    [-21, -11, Math.PI / 2],
    [-1, -29.5, 0],
    [20, -11, -Math.PI / 2],
    [-41, 14, 0],
    [5, 14, Math.PI],
  ];
  corners.forEach(([x, z, rot], idx) => {
    if (blocked(x, z, 0.7)) return;
    if (idx % 3 === 0) dumpsters.push({ x, z, rotY: rot, targetHeight: 1.2 });
    else if (idx % 3 === 1) barrels.push({ x, z, targetHeight: 0.95 });
    else tires.push({ x, z, rotY: idx * 0.8, targetHeight: 0.42 });
  });

  return {
    streetLights,
    trafficLights,
    stopSigns,
    warnSigns,
    cones,
    barriers,
    dumpsters,
    barrels,
    crates,
    tents,
    tires,
    trees,
  };
}

function Ground({
  x = 0,
  z = 0,
  w,
  d,
  y,
  tex,
  color,
  rotate = false,
  cheap = false,
}: {
  x?: number;
  z?: number;
  w: number;
  d: number;
  y: number;
  tex: THREE.Texture;
  color: string;
  rotate?: boolean;
  cheap?: boolean;
}) {
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(w, d);
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      const px = pos.getX(i) + x;
      const pz = -pos.getY(i) + z;
      if (rotate) uv.setXY(i, px, pz);
      else uv.setXY(i, pz, px);
    }
    return g;
  }, [w, d, x, z, rotate]);
  return (
    <mesh geometry={geometry} position={[x, y, z]} rotation={[-Math.PI / 2, 0, 0]}>
      {cheap ? (
        <meshLambertMaterial map={tex} color={color} />
      ) : (
        <meshStandardMaterial map={tex} color={color} roughness={0.96} metalness={0} />
      )}
    </mesh>
  );
}

/** Linha amarela gasta ao meio, passadeiras e lancis de cimento reais. */
function AvenueMarks({
  x,
  z,
  w,
  d,
  concrete,
}: {
  x: number;
  z: number;
  w: number;
  d: number;
  concrete: THREE.Texture;
}) {
  const marksGeo = useMemo(() => {
    const r = makeRng(77);
    const parts: THREE.BufferGeometry[] = [];
    for (let px = x - w / 2; px < x + w / 2; px += 4) {
      if (r() < 0.25) continue;
      parts.push(new THREE.PlaneGeometry(2.2, 0.14).rotateX(-Math.PI / 2).translate(px, 0, z));
    }
    // Passadeira perto do cruzamento com a estrada de terra (x = 26)
    for (let dz = -d / 2 + 0.8; dz <= d / 2 - 0.8; dz += 0.9) {
      parts.push(new THREE.PlaneGeometry(2.4, 0.42).rotateX(-Math.PI / 2).translate(25.8, 0, z + dz));
    }
    return mergeAll(parts);
  }, [x, z, w, d]);

  const curbs = useMemo(() => {
    const r = makeRng(78);
    const parts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      for (let px = x - w / 2; px < x + w / 2; px += 1.5) {
        if (r() < 0.18) continue;
        parts.push(new THREE.BoxGeometry(1.45, 0.15, 0.26).translate(px, 0.075, z + side * (d / 2 + 0.05)));
      }
    }
    return mergeAll(parts);
  }, [x, z, w, d]);

  return (
    <group>
      <mesh geometry={marksGeo} position={[0, 0.04, 0]}>
        <meshBasicMaterial color="#d2ab3e" transparent opacity={0.82} />
      </mesh>
      <mesh geometry={curbs}>
        <meshLambertMaterial map={concrete} color="#c5c0b5" />
      </mesh>
    </group>
  );
}

function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  for (const p of parts) {
    const g = p.index ? p.toNonIndexed() : p;
    pos.push(...(g.getAttribute("position").array as Float32Array));
    nor.push(...(g.getAttribute("normal").array as Float32Array));
    const u = g.getAttribute("uv") as THREE.BufferAttribute | undefined;
    if (u) uv.push(...(u.array as Float32Array));
    else uv.push(...new Float32Array((g.getAttribute("position").count) * 2));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

function Streets({
  map,
  dirt,
  asphalt,
  cheap,
}: {
  map: MapDef;
  dirt: THREE.Texture;
  asphalt: THREE.Texture;
  cheap: boolean;
}) {
  const geo = useMemo(() => {
    const b = map.bounds;
    const W = b.maxX - b.minX;
    const parts: Record<"dirt" | "asphalt", THREE.BufferGeometry[]> = { dirt: [], asphalt: [] };
    const plane = (x: number, z: number, w: number, d: number, y: number, rotate: boolean) => {
      const g = new THREE.PlaneGeometry(w, d);
      const uv = g.getAttribute("uv") as THREE.BufferAttribute;
      const pos = g.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        const px = pos.getX(i) + x;
        const pz = -pos.getY(i) + z;
        if (rotate) uv.setXY(i, px, pz);
        else uv.setXY(i, pz, px);
      }
      return g.rotateX(-Math.PI / 2).translate(x, y, z);
    };
    for (const s of map.streets) {
      const fullX = s.width >= W - 0.01;
      const w = fullX ? s.width + 70 : s.width;
      const d = fullX ? s.depth : s.depth + 35;
      const z = fullX ? s.z : s.z - 17.5;
      const isAsphalt = s.surface === "asphalt";
      parts[isAsphalt ? "asphalt" : "dirt"].push(plane(s.x, z, w, d, isAsphalt ? 0.03 : 0.02, !fullX));
      if (s.surface === "dirt_road") {
        const z0 = z + d / 2;
        parts.dirt.push(plane(s.x, (b.maxZ + 30 + z0) / 2 + 2, s.width, b.maxZ + 30 - z0, 0.02, true));
      }
    }
    const merge = (list: THREE.BufferGeometry[]) => (list.length ? mergeGeometries(list, false) : null);
    return { dirt: merge(parts.dirt), asphalt: merge(parts.asphalt) };
  }, [map]);

  return (
    <>
      {geo.dirt && (
        <mesh geometry={geo.dirt}>
          {cheap ? (
            <meshLambertMaterial map={dirt} />
          ) : (
            <meshStandardMaterial map={dirt} roughness={0.95} metalness={0} />
          )}
        </mesh>
      )}
      {geo.asphalt && (
        <mesh geometry={geo.asphalt}>
          {cheap ? (
            <meshLambertMaterial map={asphalt} />
          ) : (
            <meshStandardMaterial map={asphalt} roughness={0.86} metalness={0.04} />
          )}
        </mesh>
      )}
    </>
  );
}

function MudField({ mud }: { mud: readonly Rect[] }) {
  const [outer, inner] = useMemo(() => {
    const outers: THREE.BufferGeometry[] = [];
    const inners: THREE.BufferGeometry[] = [];
    mud.forEach((rect, seed) => {
      const r = makeRng(1000 + seed);
      const blob = (sx: number, sz: number, jitter: number, y: number) => {
        const g = new THREE.CircleGeometry(1, 22);
        const pos = g.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 1; i < pos.count; i++) {
          const k = 1 + (r() - 0.5) * jitter;
          pos.setXY(i, pos.getX(i) * sx * k, pos.getY(i) * sz * k);
        }
        return g.rotateX(-Math.PI / 2).translate(rect.x, y, rect.z);
      };
      outers.push(blob(rect.width / 2, rect.depth / 2, 0.35, 0.05));
      inners.push(blob(rect.width / 2.8, rect.depth / 3, 0.5, 0.06));
    });
    return [mergeAll(outers), mergeAll(inners)];
  }, [mud]);
  return (
    <>
      {outer && (
        <mesh geometry={outer}>
          <meshLambertMaterial color="#512a16" />
        </mesh>
      )}
      {inner && (
        <mesh geometry={inner}>
          <meshPhongMaterial color="#584032" shininess={45} specular="#4d3b2e" />
        </mesh>
      )}
    </>
  );
}
