"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { WeaponKind } from "@maka/shared";
import { Suspense, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Avatar, type AvatarAnim, type AvatarLook, type AvatarState } from "@/components/game/avatar/Avatar";

export type StudioStageSide = "right" | "left" | "center" | "hidden";

interface StudioBackdrop3DProps {
  look: AvatarLook;
  previewAnim: AvatarAnim;
  actionId: number;
  stageSide: StudioStageSide;
  weapon?: WeaponKind | null;
  backItem?: WeaponKind | null;
}

export default function StudioBackdrop3D({
  look,
  previewAnim,
  actionId,
  stageSide,
  weapon = null,
  backItem = null,
}: StudioBackdrop3DProps) {
  const dragAngleRef = useRef(-0.18);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);
  const [dragging, setDragging] = useState(false);

  if (stageSide === "hidden") return null;

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    draggingRef.current = true;
    lastXRef.current = e.clientX;
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    const dx = e.clientX - lastXRef.current;
    lastXRef.current = e.clientX;
    dragAngleRef.current += dx * 0.011;
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`fixed inset-0 z-0 touch-none select-none ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
    >
      <Canvas
        camera={{ position: [0, 1.18, 4.15], fov: 32 }}
        dpr={[1, 1.5]}
        gl={{ alpha: true, antialias: true }}
        onCreated={({ camera }) => camera.lookAt(0, 0.96, 0)}
      >
        <ambientLight intensity={0.85} />
        <hemisphereLight args={["#dbeafe", "#1e3a8a", 0.65]} />
        {/* Luz principal quente */}
        <directionalLight position={[2.8, 4.6, 3.4]} intensity={1.85} color="#fff9f0" />
        {/* Luz de recorte azulada lateral */}
        <directionalLight position={[-3.4, 3.0, -2.5]} intensity={1.25} color="#60a5fa" />
        {/* Brilho suave vindo do chão de estúdio */}
        <pointLight position={[0, 0.25, 1.9]} intensity={0.9} distance={5.5} color="#38bdf8" />

        <Suspense fallback={null}>
          <StageRig
            look={look}
            previewAnim={previewAnim}
            actionId={actionId}
            stageSide={stageSide}
            weapon={weapon}
            backItem={backItem}
            dragAngleRef={dragAngleRef}
            draggingRef={draggingRef}
          />
        </Suspense>
      </Canvas>
    </div>
  );
}

function StageRig({
  look,
  previewAnim,
  actionId,
  stageSide,
  weapon,
  backItem,
  dragAngleRef,
  draggingRef,
}: {
  look: AvatarLook;
  previewAnim: AvatarAnim;
  actionId: number;
  stageSide: StudioStageSide;
  weapon: WeaponKind | null;
  backItem: WeaponKind | null;
  dragAngleRef: React.MutableRefObject<number>;
  draggingRef: React.MutableRefObject<boolean>;
}) {
  const { viewport } = useThree();
  const rootRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);
  const avatarStateRef = useRef<AvatarState>({ anim: previewAnim, actionId });

  useEffect(() => {
    avatarStateRef.current = {
      anim: previewAnim,
      actionId,
      speed: previewAnim === "walk" ? 3.5 : 0,
    };
  }, [previewAnim, actionId]);

  useFrame((state, dt) => {
    if (!rootRef.current || !spinRef.current) return;

    const isWide = viewport.width >= 3.2;
    const targetX = !isWide ? 0 : stageSide === "right" ? 1.05 : stageSide === "left" ? -1.08 : 0;
    const targetY = !isWide ? 0.14 : -0.05;

    rootRef.current.position.x = THREE.MathUtils.lerp(rootRef.current.position.x, targetX, Math.min(1, dt * 8));
    rootRef.current.position.y = THREE.MathUtils.lerp(rootRef.current.position.y, targetY, Math.min(1, dt * 8));

    if (!draggingRef.current) {
      dragAngleRef.current += dt * 0.14;
    }
    const breathe = Math.sin(state.clock.elapsedTime * 1.15) * 0.035;
    spinRef.current.rotation.y = dragAngleRef.current + breathe;
  });

  return (
    <group ref={rootRef} position={[stageSide === "left" ? -1.08 : stageSide === "right" ? 1.05 : 0, -0.05, 0]}>
      {/* Sombra de contacto suave + reflexo luminoso no chão do estúdio */}
      <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.56, 40]} />
        <meshBasicMaterial color="#020b24" transparent opacity={0.45} />
      </mesh>
      <mesh position={[0, 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.25, 48]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.14} />
      </mesh>

      <group ref={spinRef}>
        <Avatar look={look} stateRef={avatarStateRef} weapon={weapon} backItem={backItem} />
      </group>
    </group>
  );
}
