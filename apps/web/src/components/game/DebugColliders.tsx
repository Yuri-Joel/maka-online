"use client";

/**
 * Depuração (tecla F3): os colisores exactamente como o servidor os usa, em arame.
 * Rectângulos das casas e bancas (verde), círculo dos jogadores (amarelo, raio PLAYER_RADIUS; e o corpo
 * PLAYER_BODY_RADIUS a tracejado) e a caixa de cada carro rodada com ele (vermelho; a metade da frente mais clara).
 */
import { useFrame } from "@react-three/fiber";
import { PLAYER_BODY_RADIUS, PLAYER_RADIUS, VEHICLE_SIZE, type MapDef, type VehicleState } from "@maka/shared";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import type { EntityStore } from "@/lib/entityStore";

const MAX_BODIES = 12;
const MAX_CARS = 24;
const Y = 0.08;

function circleGeometry(r: number, seg = 24) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
  }
  return segments(pts);
}

/** Polilinha → pares de pontos (para lineSegments). */
function segments(pts: THREE.Vector3[]) {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < pts.length - 1; i++) out.push(pts[i]!, pts[i + 1]!);
  return new THREE.BufferGeometry().setFromPoints(out);
}

export function DebugColliders({
  map,
  bodies,
  vehicleStore,
  vehicleIds,
}: {
  map: MapDef;
  /** posições dos jogadores (o local primeiro) */
  bodies: () => Array<{ x: number; z: number }>;
  vehicleStore: EntityStore<VehicleState>;
  vehicleIds: string[];
}) {
  const obstacleLines = useMemo(() => {
    const v: number[] = [];
    for (const o of map.obstacles) {
      const x0 = o.x - o.width / 2;
      const x1 = o.x + o.width / 2;
      const z0 = o.z - o.depth / 2;
      const z1 = o.z + o.depth / 2;
      for (const y of [Y, 1.6]) {
        v.push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0);
      }
      for (const [x, z] of [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ])
        v.push(x!, Y, z!, x!, 1.6, z!);
    }
    const b = map.bounds;
    v.push(b.minX, Y, b.minZ, b.maxX, Y, b.minZ, b.maxX, Y, b.minZ, b.maxX, Y, b.maxZ);
    v.push(b.maxX, Y, b.maxZ, b.minX, Y, b.maxZ, b.minX, Y, b.maxZ, b.minX, Y, b.minZ);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    return g;
  }, [map]);

  const geo = useMemo(
    () => ({
      player: circleGeometry(PLAYER_RADIUS),
      body: circleGeometry(PLAYER_BODY_RADIUS),
      box: segments(
        [
          [-0.5, -0.5],
          [0.5, -0.5],
          [0.5, 0.5],
          [-0.5, 0.5],
          [-0.5, -0.5],
          [0.5, 0.5],
        ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
      ),
    }),
    [],
  );

  const bodyRefs = useRef<Array<THREE.Group | null>>([]);
  const carRefs = useRef<Array<THREE.Group | null>>([]);

  useFrame(() => {
    const list = bodies();
    for (let i = 0; i < MAX_BODIES; i++) {
      const g = bodyRefs.current[i];
      if (!g) continue;
      const b = list[i];
      g.visible = !!b;
      if (b) g.position.set(b.x, Y, b.z);
    }
    for (let i = 0; i < MAX_CARS; i++) {
      const g = carRefs.current[i];
      if (!g) continue;
      const id = vehicleIds[i];
      const s = id ? vehicleStore.sample(id, performance.now(), 1) : null;
      const d = id ? vehicleStore.data(id) : undefined;
      g.visible = !!(s && d);
      if (!s || !d) continue;
      const size = VEHICLE_SIZE[d.kind];
      g.position.set(s.x, Y + 0.02, s.z);
      g.rotation.y = s.dir;
      g.scale.set(size.width, 1, size.length);
    }
  });

  return (
    <group>
      <lineSegments geometry={obstacleLines} renderOrder={40}>
        <lineBasicMaterial color="#22ff66" depthTest={false} />
      </lineSegments>
      {Array.from({ length: MAX_BODIES }, (_, i) => (
        <group
          key={`b${i}`}
          visible={false}
          ref={(el) => {
            bodyRefs.current[i] = el;
          }}
        >
          <lineSegments geometry={geo.player} renderOrder={41}>
            <lineBasicMaterial color={i === 0 ? "#ffd100" : "#ffffff"} depthTest={false} />
          </lineSegments>
          <lineSegments geometry={geo.body} renderOrder={41}>
            <lineBasicMaterial color="#ff9f1a" depthTest={false} transparent opacity={0.6} />
          </lineSegments>
        </group>
      ))}
      {Array.from({ length: MAX_CARS }, (_, i) => (
        <group
          key={`c${i}`}
          visible={false}
          ref={(el) => {
            carRefs.current[i] = el;
          }}
        >
          <lineSegments geometry={geo.box} renderOrder={41}>
            <lineBasicMaterial color="#ff3344" depthTest={false} />
          </lineSegments>
        </group>
      ))}
    </group>
  );
}
