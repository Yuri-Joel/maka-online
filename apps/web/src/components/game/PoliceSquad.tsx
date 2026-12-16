"use client";

import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { POLICE_SPEED, type PoliceState } from "@maka/shared";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { Avatar, type AvatarLook, type AvatarState } from "@/components/game/avatar/Avatar";
import type { EntityStore } from "@/lib/entityStore";

const POLICE_LOOK: AvatarLook = {
  sex: "male",
  modelVariant: "large",
  skin: "#5a3424",
  shirt: "#14294D",
  pants: "#101D38",
  shoes: "#111111",
  hair: "#141010",
  footwear: "tenis",
  shorts: false,
  shirtStyle: "police",
  hairStyle: "fade",
};

function PoliceOfficer({
  id,
  store,
}: {
  id: string;
  store: EntityStore<PoliceState>;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const yawRef = useRef<THREE.Group>(null);
  const sirenRef = useRef<THREE.MeshBasicMaterial>(null);
  const avatarState = useRef<AvatarState>({
    anim: "run",
    speed: POLICE_SPEED,
  });

  const look = useMemo(() => POLICE_LOOK, []);

  useFrame(({ clock }, delta) => {
    const s = store.sample(id, performance.now(), 0);
    const data = store.data(id);
    if (!rootRef.current || !s || !data) return;

    const lerp = Math.min(1, delta * 18);
    rootRef.current.position.x = THREE.MathUtils.lerp(rootRef.current.position.x, s.x, lerp);
    rootRef.current.position.z = THREE.MathUtils.lerp(rootRef.current.position.z, s.z, lerp);

    if (yawRef.current) {
      let diff = s.dir - yawRef.current.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      yawRef.current.rotation.y += diff * Math.min(1, delta * 14);
    }

    avatarState.current.anim = data.anim;
    avatarState.current.speed = POLICE_SPEED;

    if (sirenRef.current) {
      const flash = Math.floor(clock.getElapsedTime() * 6) % 2 === 0;
      sirenRef.current.color.set(flash ? "#EF4444" : "#3B82F6");
    }
  });

  return (
    <group ref={rootRef}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, 0]}>
        <ringGeometry args={[0.42, 0.56, 18]} />
        <meshBasicMaterial ref={sirenRef} color="#EF4444" />
      </mesh>
      <Billboard position={[0, 2.25, 0]}>
        <Text
          fontSize={0.25}
          color="#93C5FD"
          outlineWidth={0.04}
          outlineColor="#071933"
          anchorX="center"
          anchorY="middle"
        >
          POLÍCIA
        </Text>
      </Billboard>
      <Suspense fallback={null}>
        <group ref={yawRef}>
          <Avatar look={look} stateRef={avatarState} weapon="pau" riot />
        </group>
      </Suspense>
    </group>
  );
}

export function PoliceSquad({
  ids,
  store,
}: {
  ids: string[];
  store: EntityStore<PoliceState>;
}) {
  return (
    <>
      {ids.map((id) => (
        <PoliceOfficer key={id} id={id} store={store} />
      ))}
    </>
  );
}
