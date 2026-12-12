"use client";

/**
 * O bairro (mapa "bairro" do @maka/shared): chão de terra vermelha, ruas de terra batida, a avenida de asfalto,
 * poças de lama, casas de bloco e zinco, quiosques, a praça com a mangueira, postes e fios.
 * A colisão é a do servidor (obstáculos do MapDef); aqui só se desenha.
 */
import type { MapDef, Rect } from "@maka/shared";
import { makeRng } from "@maka/shared";
import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildBairroGeometry, SUN_DIR } from "./buildBairro";
import { applySeeThrough, seeThroughUniforms } from "./seeThrough";
import { BurningTires } from "./BurningTires";
import {
  asphaltTexture,
  blockTexture,
  dirtTexture,
  plasterTexture,
  streetDirtTexture,
  zincTexture,
} from "./textures";

export const BAIRRO_SKY = "#cfe0e8";

/** Carrinha "van" do Car Kit do Kenney (CC0), pintada de candongueiro: 1,5 (X) × 1,35 (Y) × 2,75 (Z), frente em +Z. */
const VAN_URL = "/models/vehicles/candongueiro.glb";

function ParkedVan({ x, z, width, depth }: { x: number; z: number; width: number; depth: number }) {
  const { scene } = useGLTF(VAN_URL);
  const model = useMemo(() => scene.clone(true), [scene]);
  // comprido em Z no mapa (como o modelo): só escala para ocupar o rectângulo da colisão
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
  /** telemóvel ou gráficos baixos: sem luzes pontuais (o fogo dos pneus passa a um brilho no chão) */
  cheap?: boolean;
  /** jogador local: as casas à frente dele ficam transparentes */
  targetRef?: React.RefObject<{ x: number; z: number } | null>;
}) {
  const geo = useMemo(() => buildBairroGeometry(map), [map]);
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
    }),
    [],
  );
  const mats = useMemo(() => {
    const m = {
      plaster: new THREE.MeshLambertMaterial({ vertexColors: true, map: tex.plaster }),
      block: new THREE.MeshLambertMaterial({ vertexColors: true, map: tex.block }),
      zinc: new THREE.MeshLambertMaterial({ vertexColors: true, map: tex.zinc }),
      solid: new THREE.MeshLambertMaterial({ vertexColors: true }),
      foliage: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
      wires: new THREE.LineBasicMaterial({ color: "#1a1a1a" }),
    };
    for (const mat of Object.values(m)) applySeeThrough(mat);
    return m;
  }, [tex]);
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

  const b = map.bounds;
  const W = b.maxX - b.minX;
  const D = b.maxZ - b.minZ;
  const sun = SUN_DIR.clone().multiplyScalar(60);

  return (
    <group>
      <hemisphereLight args={["#e4eef5", "#b0603a", 1.05]} />
      <directionalLight position={[sun.x, sun.y, sun.z]} intensity={1.7} color="#fff0d8" />

      {/* chão de terra vermelha (passa dos limites, para não se ver a borda) */}
      <Ground w={W + 120} d={D + 120} y={0} tex={tex.dirt} color="#ffffff" />

      {/* ruas: todas as de terra num só mesh e o asfalto noutro (2 draw calls em vez de uma por rua) */}
      <Streets map={map} dirt={tex.street} asphalt={tex.asphalt} />
      {map.streets
        .filter((s) => s.surface === "asphalt")
        .map((s, i) => (
          <AvenueMarks key={i} x={s.x} z={s.z} w={s.width + 70} d={s.depth} />
        ))}

      {map.plaza && <Ground x={map.plaza.x} z={map.plaza.z} w={map.plaza.width} d={map.plaza.depth} y={0.025} tex={tex.street} color="#f3d9c2" />}

      <MudField mud={map.mud} />

      <BurningTires lights={!cheap} />

      {/* candongueiro avariado na praça (nas partidas especiais tem a pistola em cima) */}
      <Suspense fallback={null}>
        {map.obstacles
          .filter((o) => o.kind === "candongueiro")
          .map((o) => (
            <ParkedVan key={o.id} x={o.x} z={o.z} width={o.width} depth={o.depth} />
          ))}
      </Suspense>

      {/* casas, telhados, detalhes */}
      {geo.plaster && (
        <mesh geometry={geo.plaster} material={mats.plaster} />
      )}
      {geo.block && (
        <mesh geometry={geo.block} material={mats.block} />
      )}
      {geo.zinc && (
        <mesh geometry={geo.zinc} material={mats.zinc} />
      )}
      {geo.solid && (
        <mesh geometry={geo.solid} material={mats.solid} />
      )}
      {geo.foliage && (
        <mesh geometry={geo.foliage} material={mats.foliage} />
      )}
      {geo.shadows && (
        <mesh geometry={geo.shadows} renderOrder={1}>
          <meshBasicMaterial color="#2a0f05" transparent opacity={0.22} depthWrite={false} />
        </mesh>
      )}
      <lineSegments geometry={geo.wires} material={mats.wires} />
    </group>
  );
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
}: {
  x?: number;
  z?: number;
  w: number;
  d: number;
  y: number;
  tex: THREE.Texture;
  color: string;
  rotate?: boolean;
}) {
  // UV em metros: a textura fica com o mesmo tamanho em todo o lado
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(w, d);
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      const px = pos.getX(i) + x;
      const pz = -pos.getY(i) + z;
      // nas ruas ao longo de Z, roda a textura para os sulcos seguirem a rua
      if (rotate) uv.setXY(i, px, pz);
      else uv.setXY(i, pz, px);
    }
    return g;
  }, [w, d, x, z, rotate]);
  return (
    <mesh geometry={geometry} position={[x, y, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <meshLambertMaterial map={tex} color={color} />
    </mesh>
  );
}

/** Linha amarela gasta ao meio e bermas de cimento partidas. */
function AvenueMarks({ x, z, w, d }: { x: number; z: number; w: number; d: number }) {
  const geometry = useMemo(() => {
    const r = makeRng(77);
    const parts: THREE.BufferGeometry[] = [];
    for (let px = x - w / 2; px < x + w / 2; px += 4) {
      if (r() < 0.25) continue; // tinta apagada
      parts.push(new THREE.PlaneGeometry(2.2, 0.14).rotateX(-Math.PI / 2).translate(px, 0, z));
    }
    const g = mergeAll(parts);
    return g;
  }, [x, z, w]);
  const curbs = useMemo(() => {
    const r = makeRng(78);
    const parts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      for (let px = x - w / 2; px < x + w / 2; px += 1.5) {
        if (r() < 0.2) continue; // lancil partido
        parts.push(new THREE.BoxGeometry(1.45, 0.15, 0.25).translate(px, 0.075, z + side * (d / 2 + 0.05)));
      }
    }
    return mergeAll(parts);
  }, [x, z, w, d]);
  return (
    <group>
      <mesh geometry={geometry} position={[0, 0.04, 0]}>
        <meshBasicMaterial color="#d9b13a" transparent opacity={0.8} />
      </mesh>
      <mesh geometry={curbs}>
        <meshLambertMaterial color="#a8a39a" />
      </mesh>
    </group>
  );
}

function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const p of parts) {
    const g = p.index ? p.toNonIndexed() : p;
    pos.push(...(g.getAttribute("position").array as Float32Array));
    nor.push(...(g.getAttribute("normal").array as Float32Array));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Poça de lama: borda irregular de terra molhada e água barrenta no meio, que brilha. */
/** Planos das ruas (as que atravessam o mapa continuam para fora), juntos por textura. */
function Streets({ map, dirt, asphalt }: { map: MapDef; dirt: THREE.Texture; asphalt: THREE.Texture }) {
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
        // UV em metros; nas ruas ao longo de Z roda a textura para os sulcos seguirem a rua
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
        // a estrada de terra atravessa a avenida e continua para sul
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
          <meshLambertMaterial map={dirt} />
        </mesh>
      )}
      {geo.asphalt && (
        <mesh geometry={geo.asphalt}>
          <meshLambertMaterial map={asphalt} />
        </mesh>
      )}
    </>
  );
}

/** Todas as poças de lama: a borda escura num mesh e a água brilhante noutro (2 draw calls). */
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
          <meshLambertMaterial color="#5a2e18" />
        </mesh>
      )}
      {inner && (
        <mesh geometry={inner}>
          <meshPhongMaterial color="#5e4436" shininess={40} specular="#3a2c22" />
        </mesh>
      )}
    </>
  );
}
