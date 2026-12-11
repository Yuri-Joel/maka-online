"use client";

/**
 * O bairro (mapa "bairro" do @maka/shared): chão de terra vermelha, ruas de terra batida, a avenida de asfalto,
 * poças de lama, casas de bloco e zinco, quiosques, a praça com a mangueira, postes e fios.
 * A colisão é a do servidor (obstáculos do MapDef); aqui só se desenha.
 */
import type { MapDef, Rect } from "@maka/shared";
import { makeRng } from "@maka/shared";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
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

export function BairroScene({
  map,
  targetRef,
}: {
  map: MapDef;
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

      {/* ruas */}
      {map.streets.map((s, i) => {
        const fullX = s.width >= W - 0.01;
        // as ruas continuam para fora do mapa
        const w = fullX ? s.width + 70 : s.width;
        let d = s.depth;
        let z = s.z;
        if (!fullX) {
          d = s.depth + 35;
          z = s.z - 17.5;
        }
        const isAsphalt = s.surface === "asphalt";
        return (
          <group key={i}>
            <Ground x={s.x} z={z} w={w} d={d} y={isAsphalt ? 0.03 : 0.02} tex={isAsphalt ? tex.asphalt : tex.street} color="#ffffff" rotate={!fullX} />
            {isAsphalt && <AvenueMarks x={s.x} z={s.z} w={w} d={s.depth} />}
            {s.surface === "dirt_road" && (
              // a estrada de terra atravessa a avenida e continua para sul
              <Ground x={s.x} z={(b.maxZ + 30 + (z + d / 2)) / 2 + 2} w={s.width} d={b.maxZ + 30 - (z + d / 2)} y={0.02} tex={tex.street} color="#ffffff" rotate />
            )}
          </group>
        );
      })}

      {map.plaza && <Ground x={map.plaza.x} z={map.plaza.z} w={map.plaza.width} d={map.plaza.depth} y={0.025} tex={tex.street} color="#f3d9c2" />}

      {map.mud.map((m, i) => (
        <Mud key={i} rect={m} seed={i} />
      ))}

      <BurningTires />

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
function Mud({ rect, seed }: { rect: Rect; seed: number }) {
  const [outer, inner] = useMemo(() => {
    const r = makeRng(1000 + seed);
    const blob = (sx: number, sz: number, jitter: number) => {
      const g = new THREE.CircleGeometry(1, 22);
      const pos = g.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 1; i < pos.count; i++) {
        const k = 1 + (r() - 0.5) * jitter;
        pos.setXY(i, pos.getX(i) * sx * k, pos.getY(i) * sz * k);
      }
      return g;
    };
    return [blob(rect.width / 2, rect.depth / 2, 0.35), blob(rect.width / 2.8, rect.depth / 3, 0.5)];
  }, [rect, seed]);
  return (
    <group position={[rect.x, 0, rect.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh geometry={outer} position={[0, 0, 0.05]}>
        <meshStandardMaterial color="#5a2e18" roughness={0.55} />
      </mesh>
      <mesh geometry={inner} position={[0, 0, 0.06]}>
        <meshStandardMaterial color="#6d5444" roughness={0.08} metalness={0.15} />
      </mesh>
    </group>
  );
}
