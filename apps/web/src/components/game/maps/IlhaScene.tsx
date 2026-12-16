"use client";

import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { ILHA_LAYOUT as ilhaLayout, ILHA_MAP, terrainSpeedFactor, type LayoutCollider } from "@maka/shared";
import {
  asphaltTexture,
  dirtTexture,
  sandTexture,
} from "@/components/game/bairro/textures";
import {
  KenneyFittedModel,
  KenneyPropBatch,
  type KenneyPropPlacement,
} from "@/components/game/kenney/KenneyAssets";
import { StaticGeoBuilder } from "./geoMerge";

export const ILHA_SKY = "#e39a68";

const HOUSE_PALETTE = [
  "#ebe5d9",
  "#38648f",
  "#cc8e3d",
  "#2e7e7b",
  "#a9423a",
  "#b56e78",
  "#68527d",
];

const UMBRELLA_COLORS = ["#b83a34", "#cda133", "#23789c", "#347845", "#c9672c"];

const COASTAL_HOUSES = [
  "/models/kenney/buildings-suburban/building-type-a.glb",
  "/models/kenney/buildings-suburban/building-type-b.glb",
  "/models/kenney/buildings-suburban/building-type-f.glb",
  "/models/kenney/buildings-suburban/building-type-j.glb",
] as const;

const COASTAL_TINTS = ["#efe7da", "#dfecec", "#f0ddc9", "#ffffff"] as const;

function hashStr(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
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

const WATER = ilhaLayout.shallowWater;
const DEEP_Z = ilhaLayout.bounds.maxZ;

/**
 * Ilha de Luanda: faixa costeira entre a praia e a baía ao pôr-do-sol com areia, asfalto,
 * casas costeiras Kenney 3D, postes de iluminação, barris, caixotes e guarda-sóis realistas.
 */
export function IlhaScene({
  targetRef,
  cheap = false,
}: {
  targetRef?: React.RefObject<{ x: number; z: number } | null>;
  cheap?: boolean;
}) {
  const roofRefs = useRef<Array<THREE.Group | null>>([]);
  const splashRef = useRef<THREE.Mesh>(null);
  const waterWaveRef = useRef<THREE.Mesh>(null);

  const tex = useMemo(
    () => ({
      sand: sandTexture(),
      dirt: dirtTexture(),
      asphalt: asphaltTexture(),
    }),
    [],
  );

  const planes = useMemo(
    () => ({
      sand: worldPlane(120, 68),
      inner: worldPlane(120, 17, 0, -11),
      road: worldPlane(120, 5.5),
    }),
    [],
  );

  // Substituir ~35% das casas/quiosques maiores por casas costeiras Kenney 3D
  const { kenneyHouses, skipIds } = useMemo(() => {
    const out: Array<{ col: LayoutCollider; url: string; tint: string; height: number }> = [];
    const skip = new Set<string>();
    for (const c of ilhaLayout.colliders) {
      if (c.kind !== "house") continue;
      if (c.width < 3.2 || c.depth < 3.2) continue;
      const h = hashStr(c.id);
      if (h % 3 !== 0) continue;
      skip.add(c.id);
      out.push({
        col: c,
        url: COASTAL_HOUSES[h % COASTAL_HOUSES.length]!,
        tint: COASTAL_TINTS[(h >> 3) % COASTAL_TINTS.length]!,
        height: Math.max(3.2, (c.look?.height ?? 3.0) + 0.55),
      });
    }
    return { kenneyHouses: out, skipIds: skip };
  }, []);

  const staticGeo = useMemo(() => {
    const b = new StaticGeoBuilder();

    for (const c of ilhaLayout.colliders) {
      if (skipIds.has(c.id)) continue;
      const h = c.look?.height ?? 3.0;
      const colorHex = HOUSE_PALETTE[(c.look?.color ?? 0) % HOUSE_PALETTE.length]!;

      if (c.kind === "house" || c.kind === "kiosk") {
        b.addBox(c.x, h / 2, c.z, c.width, h, c.depth, colorHex);
        b.addBox(c.x, 0.2, c.z, c.width + 0.04, 0.4, c.depth + 0.04, "#3b3a36");
        b.addBox(c.x, 0.95, c.z + c.depth / 2 + 0.02, 0.85, 1.85, 0.05, "#23272e");
        b.addBox(c.x, h + 0.1, c.z, c.width + 0.35, 0.14, c.depth + 0.35, "#8b9096", 0, 0.05, 0);
      } else if (c.kind === "wall") {
        b.addBox(c.x, h / 2, c.z, c.width, h, c.depth, colorHex);
      } else if (c.kind === "barraca") {
        b.addBox(c.x, 0.55, c.z, c.width, 1.1, c.depth, "#783f1c");
        b.addBox(c.x, 1.12, c.z, c.width + 0.16, 0.08, c.depth + 0.16, "#dfd0b4");
      } else if (c.kind === "boat") {
        b.addBox(c.x, 0.35, c.z, c.width * 0.78, 0.65, c.depth, "#1a6894");
        b.addBox(c.x - c.width * 0.42, 0.42, c.z, c.width * 0.22, 0.55, c.depth * 0.72, "#e5e1d8", 0.15);
        b.addBox(c.x + c.width * 0.42, 0.42, c.z, c.width * 0.22, 0.55, c.depth * 0.72, "#c9972e", -0.15);
        b.addBox(c.x - 0.6, 0.58, c.z, 0.35, 0.1, c.depth * 0.85, "#6b3818");
        b.addBox(c.x + 0.6, 0.58, c.z, 0.35, 0.1, c.depth * 0.85, "#6b3818");
        b.addCylinder(c.x - 1.4, 0.22, c.z + 1.0, 0.22, 0.18, 0.4, 7, "#b43a32");
      } else if (c.kind === "tree") {
        b.addCylinder(c.x, 1.2, c.z, 0.18, 0.28, 2.4, 7, "#694126", 0, 0, 0.06);
        b.addCylinder(c.x + 0.12, 3.2, c.z, 0.13, 0.18, 2.0, 7, "#7d5131", 0, 0, -0.05);
        for (let a = 0; a < 5; a++) {
          const ang = (a / 5) * Math.PI * 2;
          b.addBox(
            c.x + 0.1 + Math.cos(ang) * 1.1,
            4.15,
            c.z + Math.sin(ang) * 1.1,
            2.1,
            0.09,
            0.55,
            "#2d6b38",
            -ang,
            0,
            -0.25,
          );
        }
      }
    }

    for (const rz of ilhaLayout.roofFadeZones) {
      const hw = rz.width / 2 - 0.25;
      const hd = rz.depth / 2 - 0.25;
      for (const [px, pz] of [
        [rz.x - hw, rz.z - hd],
        [rz.x + hw, rz.z - hd],
        [rz.x - hw, rz.z + hd],
        [rz.x + hw, rz.z + hd],
      ]) {
        b.addCylinder(px, rz.roofY / 2, pz, 0.1, 0.11, rz.roofY, 6, "#694126");
      }
    }

    return b.build();
  }, [skipIds]);

  const kenneyProps = useMemo(() => {
    const lights: KenneyPropPlacement[] = [];
    const cones: KenneyPropPlacement[] = [];
    const barrels: KenneyPropPlacement[] = [];
    const crates: KenneyPropPlacement[] = [];
    const tents: KenneyPropPlacement[] = [];

    const blocked = (x: number, z: number, r = 0.7) =>
      ilhaLayout.colliders.some(
        (c) => Math.abs(c.x - x) * 2 < c.width + r * 2 && Math.abs(c.z - z) * 2 < c.depth + r * 2,
      );

    for (let x = -42; x <= 42; x += 14) {
      if (!blocked(x, -3.1, 0.5)) lights.push({ x, z: -3.1, rotY: 0, targetHeight: 4.8 });
      if (!blocked(x + 7, 3.1, 0.5)) lights.push({ x: x + 7, z: 3.1, rotY: Math.PI, targetHeight: 4.8 });
    }

    for (const rz of ilhaLayout.roofFadeZones) {
      const x = rz.x + rz.width / 2 + 0.8;
      if (!blocked(x, rz.z, 0.55)) crates.push({ x, z: rz.z, rotY: 0.3, targetHeight: 0.7 });
      const bx = rz.x - rz.width / 2 - 0.8;
      if (!blocked(bx, rz.z, 0.5)) barrels.push({ x: bx, z: rz.z, targetHeight: 0.9 });
    }

    for (const [x, z] of [
      [-14, 6.2],
      [12, 6.2],
    ] as const) {
      if (!blocked(x, z, 1.0)) tents.push({ x, z, rotY: 0, targetHeight: 2.1, tint: "#e5ceb0" });
    }

    for (const cx of [-26, 2, 24]) {
      if (!blocked(cx, 2.9, 0.4)) cones.push({ x: cx, z: 2.9, targetHeight: 0.7 });
    }

    return { lights, cones, barrels, crates, tents };
  }, []);

  const umbrellaRef = useRef<THREE.InstancedMesh>(null);
  const umbrellaPoleRef = useRef<THREE.InstancedMesh>(null);
  const chairRef = useRef<THREE.InstancedMesh>(null);

  const beachProps = useMemo(() => {
    const spots: Array<{ x: number; z: number; color: string }> = [];
    const xs = [-28, -20, -8, -1, 5, 18, 28];
    xs.forEach((x, idx) => {
      spots.push({
        x,
        z: 7.4 + (idx % 2) * 0.9,
        color: UMBRELLA_COLORS[idx % UMBRELLA_COLORS.length]!,
      });
    });
    return spots;
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    if (umbrellaRef.current && umbrellaPoleRef.current) {
      beachProps.forEach((p, i) => {
        dummy.position.set(p.x, 2.15, p.z);
        dummy.rotation.set(0, i * 0.6, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        umbrellaRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(p.color);
        umbrellaRef.current!.setColorAt(i, col);

        dummy.position.set(p.x, 1.1, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        umbrellaPoleRef.current!.setMatrixAt(i, dummy.matrix);
      });
      umbrellaRef.current.instanceMatrix.needsUpdate = true;
      if (umbrellaRef.current.instanceColor) umbrellaRef.current.instanceColor.needsUpdate = true;
      umbrellaPoleRef.current.instanceMatrix.needsUpdate = true;
    }

    if (chairRef.current) {
      let ci = 0;
      beachProps.forEach((p) => {
        for (const offset of [-0.85, 0.85]) {
          dummy.position.set(p.x + offset, 0.28, p.z + 0.25);
          dummy.rotation.set(0, offset < 0 ? 0.3 : -0.3, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          chairRef.current!.setMatrixAt(ci, dummy.matrix);
          col.set("#e5e2da");
          chairRef.current!.setColorAt(ci, col);
          ci++;
        }
      });
      chairRef.current.instanceMatrix.needsUpdate = true;
      if (chairRef.current.instanceColor) chairRef.current.instanceColor.needsUpdate = true;
    }
  }, [beachProps]);

  useEffect(
    () => () => {
      staticGeo?.dispose();
      planes.sand.dispose();
      planes.inner.dispose();
      planes.road.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
    [staticGeo, planes, tex],
  );

  useFrame(({ clock }, delta) => {
    const player = targetRef?.current;
    const t = clock.getElapsedTime();

    if (waterWaveRef.current) {
      waterWaveRef.current.position.z = WATER.z + Math.sin(t * 1.4) * 0.22;
    }

    ilhaLayout.roofFadeZones.forEach((rz, idx) => {
      const grp = roofRefs.current[idx];
      if (!grp) return;
      const under =
        !!player &&
        Math.abs(player.x - rz.x) < rz.width / 2 &&
        Math.abs(player.z - rz.z) < rz.depth / 2;
      const targetScale = under ? 0.08 : 1;
      grp.scale.y = THREE.MathUtils.lerp(grp.scale.y, targetScale, Math.min(1, delta * 10));
      grp.visible = grp.scale.y > 0.12;
    });

    if (splashRef.current && player) {
      const inWater = terrainSpeedFactor(ILHA_MAP, player.x, player.z) < 1;
      splashRef.current.visible = inWater;
      if (inWater) {
        const pulse = 0.55 + ((t * 2.2) % 1) * 0.55;
        splashRef.current.position.set(player.x, 0.07, player.z);
        splashRef.current.scale.set(pulse, 1, pulse);
      }
    }
  });

  return (
    <group>
      <hemisphereLight args={["#fbc896", "#7a361a", 1.0]} />
      <directionalLight position={[-35, 16, 18]} intensity={1.85} color="#ffd5a6" />

      {/* Areia da praia texturizada */}
      <mesh geometry={planes.sand} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        {cheap ? (
          <meshLambertMaterial map={tex.sand} />
        ) : (
          <meshStandardMaterial map={tex.sand} roughness={0.95} />
        )}
      </mesh>

      {/* Zona interior (terra batida) */}
      <mesh geometry={planes.inner} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, -11]}>
        <meshLambertMaterial map={tex.dirt} color="#d6b29a" />
      </mesh>

      {/* Estrada de asfalto texturizada no meio da Ilha */}
      <mesh geometry={planes.road} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        {cheap ? (
          <meshLambertMaterial map={tex.asphalt} />
        ) : (
          <meshStandardMaterial map={tex.asphalt} roughness={0.86} />
        )}
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]}>
        <planeGeometry args={[110, 0.2]} />
        <meshBasicMaterial color="#d2ab3e" />
      </mesh>

      {/* Água rasa e rebentação realista */}
      <mesh ref={waterWaveRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, WATER.z]}>
        <planeGeometry args={[120, WATER.depth]} />
        <meshPhongMaterial color="#1c7b9e" shininess={70} specular="#ffd9b3" transparent opacity={0.82} />
      </mesh>

      {/* Mar fundo */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, DEEP_Z + 8]}>
        <planeGeometry args={[120, 16]} />
        <meshLambertMaterial color="#0e4f73" />
      </mesh>

      <mesh ref={splashRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.35, 0.55, 14]} />
        <meshBasicMaterial color="#e0f2fe" transparent opacity={0.85} />
      </mesh>

      {/* Casas costeiras e mobiliário Kenney 3D */}
      <Suspense fallback={null}>
        {kenneyHouses.map(({ col, url, tint, height }) => (
          <KenneyFittedModel
            key={col.id}
            url={url}
            position={[col.x, 0, col.z]}
            width={col.width}
            height={height}
            depth={col.depth}
            rotY={0}
            tint={tint}
            cheap={cheap}
          />
        ))}
        <KenneyPropBatch url="/models/kenney/roads/light-curved.glb" items={kenneyProps.lights} roughness={0.5} metalness={0.4} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/roads/construction-cone.glb" items={kenneyProps.cones} roughness={0.7} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/props/barrel.glb" items={kenneyProps.barrels} roughness={0.62} metalness={0.3} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/props/box.glb" items={kenneyProps.crates} roughness={0.85} cheap={cheap} />
        <KenneyPropBatch url="/models/kenney/props/tent-canvas-half.glb" items={kenneyProps.tents} roughness={0.88} cheap={cheap} />
      </Suspense>

      {staticGeo && (
        <mesh geometry={staticGeo}>
          <meshLambertMaterial vertexColors />
        </mesh>
      )}

      {ilhaLayout.roofFadeZones.map((rz, idx) => (
        <group
          key={rz.id}
          ref={(el) => {
            roofRefs.current[idx] = el;
          }}
          position={[rz.x, rz.roofY, rz.z]}
        >
          <mesh>
            <boxGeometry args={[rz.width, 0.16, rz.depth]} />
            <meshLambertMaterial color="#b3bbc4" />
          </mesh>
          <mesh position={[0, 0.11, 0]}>
            <boxGeometry args={[rz.width + 0.15, 0.06, 0.35]} />
            <meshBasicMaterial color="#1a5896" />
          </mesh>
        </group>
      ))}

      <instancedMesh ref={umbrellaRef} args={[undefined, undefined, beachProps.length]}>
        <coneGeometry args={[1.35, 0.55, 7]} />
        <meshLambertMaterial />
      </instancedMesh>
      <instancedMesh ref={umbrellaPoleRef} args={[undefined, undefined, beachProps.length]}>
        <cylinderGeometry args={[0.04, 0.04, 2.2, 5]} />
        <meshLambertMaterial color="#694126" />
      </instancedMesh>
      <instancedMesh ref={chairRef} args={[undefined, undefined, beachProps.length * 2]}>
        <boxGeometry args={[0.5, 0.52, 0.5]} />
        <meshLambertMaterial />
      </instancedMesh>
    </group>
  );
}
