"use client";

import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { BALL_RADIUS, BALL_SYNC_HZ, GOLF2_LAYOUT as golf2Layout, type LayoutCollider } from "@maka/shared";
import {
  concreteTexture,
  dirtTexture,
  streetDirtTexture,
} from "@/components/game/bairro/textures";
import {
  KenneyFittedModel,
  KenneyPropBatch,
  type KenneyPropPlacement,
} from "@/components/game/kenney/KenneyAssets";
import { StaticGeoBuilder } from "./geoMerge";

export const GOLF2_SKY = "#9fc4e0";

const GOLF2_PALETTE = [
  "#265985", // azul desbotado de candongueiro
  "#e2ddd2", // cal gasta
  "#c98a38", // ocre quente
  "#2c7e7b", // turquesa desbotada
  "#9e3b3b", // vermelho tijolo
  "#b86c79", // rosa velho de salão
  "#c76b30", // laranja terracota
  "#78736a", // bloco de cimento à vista
];

const KENNEY_BUILDINGS = [
  "/models/kenney/buildings-suburban/building-type-a.glb",
  "/models/kenney/buildings-suburban/building-type-d.glb",
  "/models/kenney/buildings-suburban/building-type-f.glb",
  "/models/kenney/buildings-industrial/building-a.glb",
  "/models/kenney/buildings-industrial/building-b.glb",
] as const;

const BUILDING_TINTS = ["#eadcc8", "#dfd3c2", "#d4dde3", "#e6ceb7"] as const;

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

function worldPlane(w: number, d: number, x = 0, z = 0) {
  const g = new THREE.PlaneGeometry(w, d);
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, pos.getX(i) + x, -pos.getY(i) + z);
  }
  return g;
}

/** Bola vista pelo cliente: posição actual e anterior do estado (10 Hz) e quando chegou a actual. */
export interface BallView {
  active: boolean;
  x: number;
  z: number;
  px: number;
  pz: number;
  at: number;
}

const BALL_STEP_MS = 1000 / BALL_SYNC_HZ;

/**
 * Golf 2: musseque denso ao redor do Campo do Bairro (terra vermelha, balizas, bola chutável,
 * casas de bloco/zinco e edifícios Kenney 3D, valas com betão, gambiarras e adereços de rua).
 */
export function Golf2Scene({
  ballRef: ballState,
  cheap = false,
}: {
  ballRef?: React.RefObject<BallView>;
  cheap?: boolean;
}) {
  const ballRef = useRef<THREE.Mesh>(null);
  const ballShown = useRef({ x: golf2Layout.ball.start.x, z: golf2Layout.ball.start.z });
  const dustRef = useRef<THREE.Points>(null);

  const tex = useMemo(
    () => ({
      dirt: dirtTexture(),
      street: streetDirtTexture(),
      concrete: concreteTexture(),
    }),
    [],
  );

  const planeGeos = useMemo(
    () => ({
      ground: worldPlane(120, 100),
      pitch: worldPlane(golf2Layout.pitch.width, golf2Layout.pitch.depth),
      streets: golf2Layout.streets.map((s) => worldPlane(s.width, s.depth, s.x, s.z)),
    }),
    [],
  );

  // Seleccionar ~30% das casas/negócios maiores para modelos 3D Kenney (com base exacta no colisor)
  const { kenneyBuildings, skipIds } = useMemo(() => {
    const out: Array<{ col: LayoutCollider; url: string; rotY: number; tint: string; height: number }> = [];
    const skip = new Set<string>();
    for (const c of golf2Layout.colliders) {
      if (c.kind === "wall") continue;
      if (c.width < 3.4 || c.depth < 3.4) continue;
      const h = hashStr(c.id);
      if (h % 3 !== 0) continue;
      skip.add(c.id);
      const url = KENNEY_BUILDINGS[h % KENNEY_BUILDINGS.length]!;
      out.push({
        col: c,
        url,
        rotY: frontToRotY(c.look?.front),
        tint: BUILDING_TINTS[(h >> 3) % BUILDING_TINTS.length]!,
        height: Math.max(3.2, (c.look?.height ?? 3.0) + 0.5),
      });
    }
    return { kenneyBuildings: out, skipIds: skip };
  }, []);

  const { staticGeo, wireGeo } = useMemo(() => {
    const b = new StaticGeoBuilder();
    const wireVerts: number[] = [];

    for (const c of golf2Layout.colliders) {
      if (skipIds.has(c.id)) continue;
      const h = c.look?.height ?? 3.0;
      const colorHex = GOLF2_PALETTE[(c.look?.color ?? 0) % GOLF2_PALETTE.length]!;

      if (c.kind === "wall") {
        b.addBox(c.x, h / 2, c.z, c.width, h, c.depth, "#756f66");
        b.addBox(c.x, h + 0.04, c.z, c.width + 0.06, 0.08, c.depth + 0.06, "#949088");
        continue;
      }

      b.addBox(c.x, h / 2, c.z, c.width, h, c.depth, colorHex);
      b.addBox(c.x, 0.18, c.z, c.width + 0.05, 0.36, c.depth + 0.05, "#3a3530");

      const front = c.look?.front ?? "s";
      if (front === "s") b.addBox(c.x, 0.9, c.z + c.depth / 2 + 0.02, 0.85, 1.8, 0.05, "#23272e");
      else if (front === "n") b.addBox(c.x, 0.9, c.z - c.depth / 2 - 0.02, 0.85, 1.8, 0.05, "#23272e");
      else if (front === "e") b.addBox(c.x + c.width / 2 + 0.02, 0.9, c.z, 0.05, 1.8, 0.85, "#23272e");
      else b.addBox(c.x - c.width / 2 - 0.02, 0.9, c.z, 0.05, 1.8, 0.85, "#23272e");

      b.addBox(c.x, h + 0.09, c.z, c.width + 0.3, 0.12, c.depth + 0.3, "#8b9096", 0, 0.04, 0);
      b.addBox(c.x - c.width * 0.25, h + 0.2, c.z + 0.4, 0.45, 0.14, 0.45, "#1f1f22");
      b.addBox(c.x + c.width * 0.22, h + 0.19, c.z - 0.4, 0.26, 0.16, 0.26, "#57534e");

      if (c.kind === "house" && Math.abs(Math.round(c.x)) % 2 === 0) {
        b.addCylinder(c.x + c.width * 0.25, h + 0.52, c.z, 0.45, 0.45, 0.72, 8, "#1e4f8a");
      }
      if (c.kind === "house" && Math.abs(Math.round(c.z)) % 3 === 1) {
        b.addCylinder(c.x - c.width * 0.28, h + 0.45, c.z - c.depth * 0.2, 0.32, 0.08, 0.12, 7, "#d6d9de", 0.7);
      }

      if (c.look?.sign) {
        const sz = front === "n" ? c.z - c.depth / 2 - 0.05 : c.z + c.depth / 2 + 0.05;
        const sx = front === "e" ? c.x + c.width / 2 + 0.05 : c.x;
        b.addBox(sx, h - 0.35, sz, front === "e" ? 0.06 : 2.6, 0.48, front === "e" ? 2.4 : 0.06, "#d4a62a");
      }
    }

    const p = golf2Layout.pitch;
    const hw = p.width / 2;
    const gw = p.goalWidth / 2;
    for (const gx of [-hw, hw]) {
      b.addCylinder(gx, 1.1, -gw, 0.06, 0.06, 2.2, 6, "#d8dee6");
      b.addCylinder(gx, 1.1, gw, 0.06, 0.06, 2.2, 6, "#d8dee6");
      b.addBox(gx, 2.2, 0, 0.1, 0.1, p.goalWidth, "#d8dee6");
    }

    for (const [cx, cz] of [
      [-hw, -p.depth / 2],
      [hw, -p.depth / 2],
      [-hw, p.depth / 2],
      [hw, p.depth / 2],
    ]) {
      b.addBox(cx, 0.12, cz, 0.36, 0.22, 0.36, "#e5e2da");
    }

    const poles: Array<[number, number]> = golf2Layout.poles.map((pt) => [pt.x, pt.z]);
    for (const [px, pz] of poles) {
      b.addCylinder(px, 2.6, pz, 0.09, 0.12, 5.2, 6, "#4d3a2c");
      b.addBox(px, 5.0, pz, 0.7, 0.08, 0.08, "#334155");
    }
    const wirePairs: Array<[number, number]> = [
      [0, 1],
      [1, 2],
      [3, 4],
      [4, 5],
      [0, 3],
      [2, 5],
    ];
    for (const [ia, ib] of wirePairs) {
      const a = poles[ia]!;
      const bPole = poles[ib]!;
      wireVerts.push(a[0], 4.95, a[1], bPole[0], 4.95, bPole[1]);
      wireVerts.push(a[0], 4.75, a[1], bPole[0], 4.75, bPole[1]);
    }

    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute("position", new THREE.Float32BufferAttribute(wireVerts, 3));

    return { staticGeo: b.build(), wireGeo: wGeo };
  }, [skipIds]);

  const kenneyProps = useMemo(() => {
    const barrels: KenneyPropPlacement[] = [];
    const crates: KenneyPropPlacement[] = [];
    const tires: KenneyPropPlacement[] = [];
    const trees: KenneyPropPlacement[] = [];
    const lights: KenneyPropPlacement[] = [];

    const blocked = (x: number, z: number, r = 0.75) =>
      golf2Layout.colliders.some(
        (c) => Math.abs(c.x - x) * 2 < c.width + r * 2 && Math.abs(c.z - z) * 2 < c.depth + r * 2,
      ) ||
      (Math.abs(x) < golf2Layout.pitch.width / 2 + 1 && Math.abs(z) < golf2Layout.pitch.depth / 2 + 1);

    for (const p of golf2Layout.poles) {
      if (!blocked(p.x + 0.5, p.z, 0.4)) {
        lights.push({ x: p.x + 0.5, z: p.z, rotY: p.z < 0 ? 0 : Math.PI, targetHeight: 4.9 });
      }
    }

    for (const [x, z] of [
      [-13.5, -8.5],
      [13.5, -8.5],
      [-13.5, 8.5],
      [13.5, 8.5],
      [-22, 11.5],
      [22, 11.5],
    ] as const) {
      if (!blocked(x, z, 0.7)) trees.push({ x, z, targetHeight: 4.3 });
    }

    for (const [x, z, kind] of [
      [-12.2, -5.8, "barrel"],
      [12.2, -5.8, "crate"],
      [-12.2, 5.8, "crate"],
      [12.2, 5.8, "barrel"],
      [-16.5, 0, "tire"],
      [16.5, 0, "tire"],
    ] as const) {
      if (blocked(x, z, 0.55)) continue;
      if (kind === "barrel") barrels.push({ x, z, targetHeight: 0.92 });
      else if (kind === "crate") crates.push({ x, z, rotY: 0.4, targetHeight: 0.7 });
      else tires.push({ x, z, rotY: 0.7, targetHeight: 0.42 });
    }

    return { barrels, crates, tires, trees, lights };
  }, []);

  const tireBenchRef = useRef<THREE.InstancedMesh>(null);
  const benchPositions = useMemo(() => {
    const pts: Array<[number, number]> = [];
    for (let x = -8; x <= 8; x += 4) {
      pts.push([x, -6.6]);
      pts.push([x, 6.6]);
    }
    return pts;
  }, []);

  useEffect(() => {
    if (!tireBenchRef.current) return;
    const dummy = new THREE.Object3D();
    benchPositions.forEach(([x, z], i) => {
      dummy.position.set(x, 0.15, z);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      tireBenchRef.current!.setMatrixAt(i, dummy.matrix);
    });
    tireBenchRef.current.instanceMatrix.needsUpdate = true;
  }, [benchPositions]);

  const dustGeo = useMemo(() => {
    const count = 90;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (((i * 73) % 100) / 100 - 0.5) * 22;
      pos[i * 3 + 1] = 0.4 + ((i * 37) % 100) / 45;
      pos[i * 3 + 2] = (((i * 53) % 100) / 100 - 0.5) * 14;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  useEffect(
    () => () => {
      staticGeo?.dispose();
      wireGeo.dispose();
      dustGeo.dispose();
      planeGeos.ground.dispose();
      planeGeos.pitch.dispose();
      for (const sg of planeGeos.streets) sg.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
    [staticGeo, wireGeo, dustGeo, planeGeos, tex],
  );

  useFrame(({ clock }, delta) => {
    if (dustRef.current) {
      dustRef.current.rotation.y = clock.getElapsedTime() * 0.04;
    }

    const view = ballState?.current;
    const bp = ballShown.current;
    let vx = 0;
    let vz = 0;
    if (view?.active) {
      const k = Math.min(1, (performance.now() - view.at) / BALL_STEP_MS);
      const nx = view.px + (view.x - view.px) * k;
      const nz = view.pz + (view.z - view.pz) * k;
      vx = delta > 0 ? (nx - bp.x) / delta : 0;
      vz = delta > 0 ? (nz - bp.z) / delta : 0;
      bp.x = nx;
      bp.z = nz;
    }

    if (ballRef.current) {
      ballRef.current.position.set(bp.x, BALL_RADIUS, bp.z);
      ballRef.current.rotation.z -= (vx * delta) / BALL_RADIUS;
      ballRef.current.rotation.x += (vz * delta) / BALL_RADIUS;
    }
  });

  return (
    <group>
      <hemisphereLight args={["#dbeafe", "#7f3d21", 1.05]} />
      <directionalLight position={[12, 36, 8]} intensity={1.9} color="#fff4dc" />

      {/* Terra vermelha texturizada do Golf 2 */}
      <mesh geometry={planeGeos.ground} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        {cheap ? (
          <meshLambertMaterial map={tex.dirt} />
        ) : (
          <meshStandardMaterial map={tex.dirt} roughness={0.96} />
        )}
      </mesh>

      {/* Ruas de terra batida */}
      {golf2Layout.streets.map((s, i) => (
        <mesh
          key={i}
          geometry={planeGeos.streets[i]!}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[s.x, 0.015, s.z]}
        >
          <meshLambertMaterial map={tex.street} color={s.surface === "dirt_road" ? "#9d7f70" : "#b89f8d"} />
        </mesh>
      ))}

      {/* Valas abertas e passagens de betão texturizado */}
      {golf2Layout.valas.map((v) => (
        <mesh key={v.id} rotation={[-Math.PI / 2, 0, 0]} position={[v.x, 0.02, v.z]}>
          <planeGeometry args={[v.width, v.depth]} />
          <meshLambertMaterial color="#272321" />
        </mesh>
      ))}
      {golf2Layout.crossings.map((c) => (
        <mesh key={`${c.x}:${c.z}`} position={[c.x, 0.035, c.z]}>
          <boxGeometry args={[c.width, 0.06, c.depth]} />
          <meshLambertMaterial map={tex.concrete} color="#bcb7ad" />
        </mesh>
      ))}

      {/* Campo do Bairro */}
      <mesh geometry={planeGeos.pitch} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.022, 0]}>
        <meshLambertMaterial map={tex.street} color="#dfbaa0" />
      </mesh>

      {/* Linhas de cal */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]}>
        <planeGeometry args={[0.14, golf2Layout.pitch.depth - 0.6]} />
        <meshBasicMaterial color="#e7e5e0" transparent opacity={0.48} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, -golf2Layout.pitch.depth / 2 + 0.3]}>
        <planeGeometry args={[golf2Layout.pitch.width - 0.6, 0.14]} />
        <meshBasicMaterial color="#e7e5e0" transparent opacity={0.42} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, golf2Layout.pitch.depth / 2 - 0.3]}>
        <planeGeometry args={[golf2Layout.pitch.width - 0.6, 0.14]} />
        <meshBasicMaterial color="#e7e5e0" transparent opacity={0.42} />
      </mesh>

      {/* Bola chutável */}
      <mesh ref={ballRef} position={[golf2Layout.ball.start.x, BALL_RADIUS, golf2Layout.ball.start.z]}>
        <icosahedronGeometry args={[BALL_RADIUS, 1]} />
        <meshStandardMaterial color="#ebeae4" roughness={0.6} />
      </mesh>

      <points ref={dustRef} geometry={dustGeo}>
        <pointsMaterial color="#edd1b2" size={0.14} transparent opacity={0.5} sizeAttenuation />
      </points>

      {/* Edifícios e adereços Kenney 3D */}
      <Suspense fallback={null}>
        {kenneyBuildings.map(({ col, url, rotY, tint, height }) => (
          <KenneyFittedModel
            key={col.id}
            url={url}
            position={[col.x, 0, col.z]}
            width={col.width}
            height={height}
            depth={col.depth}
            rotY={rotY}
            tint={tint}
            cheap={cheap}
          />
        ))}
        <KenneyPropBatch url="/models/kenney/roads/light-curved.glb" items={kenneyProps.lights} roughness={0.5} metalness={0.4} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/buildings-suburban/tree-large.glb" items={kenneyProps.trees} roughness={0.88} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/props/barrel.glb" items={kenneyProps.barrels} roughness={0.62} metalness={0.3} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/props/box.glb" items={kenneyProps.crates} roughness={0.85} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/vehicles/debris-tire.glb" items={kenneyProps.tires} roughness={0.9} cheap={cheap} />
      </Suspense>

      {staticGeo && (
        <mesh geometry={staticGeo}>
          <meshLambertMaterial vertexColors />
        </mesh>
      )}

      <lineSegments geometry={wireGeo}>
        <lineBasicMaterial color="#1c1917" />
      </lineSegments>

      <instancedMesh ref={tireBenchRef} args={[undefined, undefined, benchPositions.length]}>
        <torusGeometry args={[0.38, 0.14, 6, 10]} />
        <meshLambertMaterial color="#1d1c1a" />
      </instancedMesh>
    </group>
  );
}
