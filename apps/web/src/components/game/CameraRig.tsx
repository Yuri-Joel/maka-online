"use client";

import { useFrame } from "@react-three/fiber";
import { MAP_BOUNDS, type Bounds } from "@maka/shared";
import { useRef } from "react";
import * as THREE from "three";
import { fx } from "@/lib/fx";

export type CameraViewMode = "iso" | "second" | "first";

export const CAMERA_VIEW_LABEL: Record<CameraViewMode, string> = {
  iso: "Atual",
  second: "2ª Pessoa",
  first: "1ª Pessoa",
};

interface CameraRigProps {
  targetRef: React.RefObject<{ x: number; z: number; dir?: number }>;
  /** limites do mapa actual (por omissão, a fila da água) */
  bounds?: Bounds;
  mode?: CameraViewMode;
  cameraYawRef?: React.MutableRefObject<number>;
}

const CAMERA_OFFSET = new THREE.Vector3(0, 12, 11);
const LOOK_AHEAD_Z = -1.2;

function lerpAngle(cur: number, target: number, t: number): number {
  let diff = target - cur;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return cur + diff * t;
}

export function CameraRig({
  targetRef,
  bounds = MAP_BOUNDS,
  mode = "iso",
  cameraYawRef,
}: CameraRigProps) {
  const currentLookAt = useRef(new THREE.Vector3(0, 0.8, 0));
  const yawRef = useRef(0);
  const desiredPos = useRef(new THREE.Vector3(0, 12, 11));
  const desiredLook = useRef(new THREE.Vector3(0, 0.8, 0));

  useFrame(({ camera }, delta) => {
    const target = targetRef.current;
    if (!target) return;

    const smoothFactor = 1 - Math.exp(-8 * delta);

    if (mode === "iso") {
      const clampedX = Math.max(bounds.minX + 5, Math.min(bounds.maxX - 5, target.x));
      const clampedZ = Math.max(bounds.minZ + 4, Math.min(bounds.maxZ - 4, target.z));

      currentLookAt.current.x = THREE.MathUtils.lerp(currentLookAt.current.x, clampedX, smoothFactor);
      currentLookAt.current.y = THREE.MathUtils.lerp(currentLookAt.current.y, 0.8, smoothFactor);
      currentLookAt.current.z = THREE.MathUtils.lerp(currentLookAt.current.z, clampedZ + LOOK_AHEAD_Z, smoothFactor);

      desiredPos.current.set(
        currentLookAt.current.x + CAMERA_OFFSET.x,
        CAMERA_OFFSET.y,
        currentLookAt.current.z + CAMERA_OFFSET.z,
      );
      camera.position.lerp(desiredPos.current, 1 - Math.exp(-10 * delta));
      camera.lookAt(currentLookAt.current);
    } else {
      const targetDir = target.dir ?? yawRef.current;
      let diff = targetDir - yawRef.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      // Em 1ª/2ª pessoa, andar para trás (S) não vira a câmara 180° de golpe
      if (Math.abs(diff) < 2.2) {
        const yawSmooth = 1 - Math.exp(-(mode === "first" ? 5.5 : 4.2) * delta);
        yawRef.current = lerpAngle(yawRef.current, targetDir, yawSmooth);
      }
      if (cameraYawRef) cameraYawRef.current = yawRef.current;

      const sin = Math.sin(yawRef.current);
      const cos = Math.cos(yawRef.current);

      if (mode === "first") {
        desiredPos.current.set(target.x + sin * 0.28, 1.48, target.z + cos * 0.28);
        desiredLook.current.set(target.x + sin * 8, 1.28, target.z + cos * 8);
        camera.position.lerp(desiredPos.current, 1 - Math.exp(-18 * delta));
        currentLookAt.current.lerp(desiredLook.current, 1 - Math.exp(-18 * delta));
        camera.lookAt(currentLookAt.current);
      } else {
        // 2ª Pessoa: câmara próxima atrás do personagem (visão de acção)
        const rawX = target.x - sin * 4.2;
        const rawZ = target.z - cos * 4.2;
        desiredPos.current.set(
          Math.max(bounds.minX + 0.8, Math.min(bounds.maxX - 0.8, rawX)),
          2.55,
          Math.max(bounds.minZ + 0.8, Math.min(bounds.maxZ - 0.8, rawZ)),
        );
        desiredLook.current.set(target.x + sin * 2.2, 1.35, target.z + cos * 2.2);
        camera.position.lerp(desiredPos.current, 1 - Math.exp(-9 * delta));
        currentLookAt.current.lerp(desiredLook.current, 1 - Math.exp(-11 * delta));
        camera.lookAt(currentLookAt.current);
      }
    }

    // tremor dos golpes (decai depressa)
    if (fx.shake > 0.002) {
      camera.position.x += (Math.random() * 2 - 1) * fx.shake;
      camera.position.y += (Math.random() * 2 - 1) * fx.shake * 0.6;
      fx.shake *= Math.exp(-18 * delta);
    } else fx.shake = 0;
  });

  return null;
}
