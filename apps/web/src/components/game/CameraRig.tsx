"use client";

import { useFrame } from "@react-three/fiber";
import { MAP_BOUNDS, type Bounds } from "@maka/shared";
import { useRef } from "react";
import * as THREE from "three";
import { fx } from "@/lib/fx";

interface CameraRigProps {
  targetRef: React.RefObject<{ x: number; z: number }>;
  /** limites do mapa actual (por omissão, a fila da água) */
  bounds?: Bounds;
}

const CAMERA_OFFSET = new THREE.Vector3(0, 12, 11);
const LOOK_AHEAD_Z = -1.2;

export function CameraRig({ targetRef, bounds = MAP_BOUNDS }: CameraRigProps) {
  const currentLookAt = useRef(new THREE.Vector3(0, 0.8, 0));

  useFrame(({ camera }, delta) => {
    const target = targetRef.current;
    if (!target) return;

    const clampedX = Math.max(
      bounds.minX + 5,
      Math.min(bounds.maxX - 5, target.x),
    );
    const clampedZ = Math.max(
      bounds.minZ + 4,
      Math.min(bounds.maxZ - 4, target.z),
    );

    const desiredLookAtX = clampedX;
    const desiredLookAtZ = clampedZ + LOOK_AHEAD_Z;

    const smoothFactor = 1 - Math.exp(-8 * delta);

    currentLookAt.current.x = THREE.MathUtils.lerp(
      currentLookAt.current.x,
      desiredLookAtX,
      smoothFactor,
    );
    currentLookAt.current.z = THREE.MathUtils.lerp(
      currentLookAt.current.z,
      desiredLookAtZ,
      smoothFactor,
    );

    camera.position.set(
      currentLookAt.current.x + CAMERA_OFFSET.x,
      CAMERA_OFFSET.y,
      currentLookAt.current.z + CAMERA_OFFSET.z,
    );
    camera.lookAt(currentLookAt.current);
    // tremor dos golpes (decai depressa)
    if (fx.shake > 0.002) {
      camera.position.x += (Math.random() * 2 - 1) * fx.shake;
      camera.position.y += (Math.random() * 2 - 1) * fx.shake * 0.6;
      fx.shake *= Math.exp(-18 * delta);
    } else fx.shake = 0;
  });

  return null;
}
