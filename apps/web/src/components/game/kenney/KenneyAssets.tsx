"use client";

import { useGLTF } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { applySeeThrough } from "@/components/game/bairro/seeThrough";

export interface KenneyMatOptions {
  cheap?: boolean;
  seeThrough?: boolean;
  tint?: string;
  roughness?: number;
  metalness?: number;
  vertexColors?: boolean;
}

export function enhanceKenneyMaterial(
  src: THREE.Material,
  {
    cheap = false,
    seeThrough = false,
    tint,
    roughness = 0.78,
    metalness = 0.08,
    vertexColors = false,
  }: KenneyMatOptions = {},
): THREE.Material {
  const stdSrc = src as THREE.MeshStandardMaterial;
  const baseColor = tint ? new THREE.Color(tint) : stdSrc.color ? stdSrc.color.clone() : new THREE.Color("#ffffff");
  const mat = cheap
    ? new THREE.MeshLambertMaterial({
        map: stdSrc.map ?? null,
        color: baseColor,
        transparent: stdSrc.transparent,
        opacity: stdSrc.opacity,
        side: stdSrc.side,
        vertexColors,
      })
    : new THREE.MeshStandardMaterial({
        map: stdSrc.map ?? null,
        color: baseColor,
        roughness: stdSrc.map ? roughness : Math.min(roughness, 0.7),
        metalness: stdSrc.metalness > 0.2 ? stdSrc.metalness : metalness,
        transparent: stdSrc.transparent,
        opacity: stdSrc.opacity,
        side: stdSrc.side,
        vertexColors,
      });

  if (seeThrough) applySeeThrough(mat);
  return mat;
}

interface MergedBucket {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

function normalizeGeometry(src: THREE.BufferGeometry, worldMat: THREE.Matrix4, color?: THREE.Color): THREE.BufferGeometry {
  const g = (src.index ? src.toNonIndexed() : src.clone()).applyMatrix4(worldMat);
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== "position" && attr !== "normal" && attr !== "uv") {
      g.deleteAttribute(attr);
    }
  }
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  if (!g.getAttribute("uv")) {
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  }
  if (color) {
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      cols[i * 3] = color.r;
      cols[i * 3 + 1] = color.g;
      cols[i * 3 + 2] = color.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  }
  return g;
}

/**
 * Renderiza um modelo Kenney ajustado exactamente à caixa [width, height, depth] (com base em y = 0),
 * fundindo as submalhas por material para minimizar draw calls.
 */
export function KenneyFittedModel({
  url,
  position,
  width,
  height,
  depth,
  rotY = 0,
  tint,
  roughness = 0.78,
  metalness = 0.08,
  cheap = false,
  seeThrough = false,
  castShadow = false,
}: {
  url: string;
  position: [number, number, number];
  width: number;
  height: number;
  depth: number;
  rotY?: number;
  tint?: string;
  roughness?: number;
  metalness?: number;
  cheap?: boolean;
  seeThrough?: boolean;
  castShadow?: boolean;
}) {
  const { scene } = useGLTF(url);

  const buckets = useMemo(() => {
    const clone = scene.clone(true);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    // Se rodado 90°/270°, o eixo X do modelo passa a alinhar com depth e Z com width
    const sideways = Math.abs(Math.sin(rotY)) > 0.7;
    const sx = (sideways ? depth : width) / Math.max(0.01, size.x);
    const sy = height / Math.max(0.01, size.y);
    const sz = (sideways ? width : depth) / Math.max(0.01, size.z);

    const rootTransform = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0, 0),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
      new THREE.Vector3(sx, sy, sz),
    );
    const centerShift = new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z);
    const preMat = new THREE.Matrix4().multiplyMatrices(rootTransform, centerShift);

    const groups = new Map<string, { srcMat: THREE.Material; parts: THREE.BufferGeometry[] }>();
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const srcMat = Array.isArray(mesh.material) ? mesh.material[0]! : (mesh.material as THREE.Material);
      const key = srcMat.uuid;
      const worldMat = new THREE.Matrix4().multiplyMatrices(preMat, mesh.matrixWorld);
      const part = normalizeGeometry(mesh.geometry, worldMat);
      const entry = groups.get(key);
      if (entry) entry.parts.push(part);
      else groups.set(key, { srcMat, parts: [part] });
    });

    const out: MergedBucket[] = [];
    for (const { srcMat, parts } of groups.values()) {
      const merged = parts.length === 1 ? parts[0]! : mergeGeometries(parts, false);
      if (parts.length > 1) {
        for (const p of parts) p.dispose();
      }
      if (!merged) continue;
      merged.computeBoundingSphere();
      out.push({
        geometry: merged,
        material: enhanceKenneyMaterial(srcMat, { cheap, seeThrough, tint, roughness, metalness }),
      });
    }
    return out;
  }, [scene, width, height, depth, rotY, cheap, seeThrough, tint, roughness, metalness]);

  useEffect(
    () => () => {
      for (const b of buckets) {
        b.geometry.dispose();
        b.material.dispose();
      }
    },
    [buckets],
  );

  return (
    <group position={position}>
      {buckets.map((b, i) => (
        <mesh
          key={i}
          geometry={b.geometry}
          material={b.material}
          castShadow={castShadow}
          receiveShadow={!cheap}
        />
      ))}
    </group>
  );
}

export interface KenneyPropPlacement {
  x: number;
  y?: number;
  z: number;
  rotY?: number;
  targetHeight: number;
  tint?: string;
}

/**
 * Junta dezenas de instâncias de um mesmo modelo Kenney num único draw call (por material),
 * com suporte a altura alvo exacta e cor por instância via vertexColors.
 */
export function KenneyPropBatch({
  url,
  items,
  roughness = 0.78,
  metalness = 0.1,
  cheap = false,
  seeThrough = false,
}: {
  url: string;
  items: readonly KenneyPropPlacement[];
  roughness?: number;
  metalness?: number;
  cheap?: boolean;
  seeThrough?: boolean;
}) {
  const { scene } = useGLTF(url);

  const buckets = useMemo(() => {
    if (items.length === 0) return [];
    const clone = scene.clone(true);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const unitH = Math.max(0.01, size.y);
    const hasTint = items.some((it) => !!it.tint);

    const unitMeshes: Array<{ srcMat: THREE.Material; geo: THREE.BufferGeometry; world: THREE.Matrix4 }> = [];
    const shift = new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z);
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const srcMat = Array.isArray(mesh.material) ? mesh.material[0]! : (mesh.material as THREE.Material);
      unitMeshes.push({
        srcMat,
        geo: mesh.geometry,
        world: new THREE.Matrix4().multiplyMatrices(shift, mesh.matrixWorld),
      });
    });

    const groups = new Map<string, { srcMat: THREE.Material; parts: THREE.BufferGeometry[] }>();
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const posVec = new THREE.Vector3();
    const scaleVec = new THREE.Vector3();
    const instMat = new THREE.Matrix4();
    const combinedMat = new THREE.Matrix4();

    for (const item of items) {
      const s = item.targetHeight / unitH;
      posVec.set(item.x, item.y ?? 0, item.z);
      q.setFromAxisAngle(yAxis, item.rotY ?? 0);
      scaleVec.set(s, s, s);
      instMat.compose(posVec, q, scaleVec);
      const color = hasTint ? new THREE.Color(item.tint ?? "#ffffff") : undefined;

      for (const um of unitMeshes) {
        combinedMat.multiplyMatrices(instMat, um.world);
        const part = normalizeGeometry(um.geo, combinedMat, color);
        const entry = groups.get(um.srcMat.uuid);
        if (entry) entry.parts.push(part);
        else groups.set(um.srcMat.uuid, { srcMat: um.srcMat, parts: [part] });
      }
    }

    const out: MergedBucket[] = [];
    for (const { srcMat, parts } of groups.values()) {
      const merged = parts.length === 1 ? parts[0]! : mergeGeometries(parts, false);
      if (parts.length > 1) {
        for (const p of parts) p.dispose();
      }
      if (!merged) continue;
      merged.computeBoundingSphere();
      out.push({
        geometry: merged,
        material: enhanceKenneyMaterial(srcMat, {
          cheap,
          seeThrough,
          roughness,
          metalness,
          vertexColors: hasTint,
        }),
      });
    }
    return out;
  }, [scene, items, roughness, metalness, cheap, seeThrough]);

  useEffect(
    () => () => {
      for (const b of buckets) {
        b.geometry.dispose();
        b.material.dispose();
      }
    },
    [buckets],
  );

  if (buckets.length === 0) return null;
  return (
    <group>
      {buckets.map((b, i) => (
        <mesh key={i} geometry={b.geometry} material={b.material} receiveShadow={!cheap} />
      ))}
    </group>
  );
}
