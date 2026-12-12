"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { BALL_RADIUS, BALL_SYNC_HZ, GOLF2_LAYOUT as golf2Layout } from "@maka/shared";
import { StaticGeoBuilder } from "./geoMerge";

export const GOLF2_SKY = "#93c5fd";

const GOLF2_PALETTE = [
  "#0057B8", // candongueiro blue
  "#f4f1ea", // whitewashed
  "#f59e0b", // ochre yellow
  "#14b8a6", // turquoise
  "#e11d48", // vibrant red
  "#ec4899", // salon pink
  "#f97316", // orange
  "#78716c", // unplastered grey cement block
];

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
 * casas de bloco e zinco com pneus/pedras/tanques/antenas no telhado, valas e gambiarras).
 * Colisores, valas, postes e campo vêm de @maka/shared (GOLF2_LAYOUT). A bola é do servidor (física lá, 10 Hz no
 * estado); aqui só se interpola entre as duas últimas posições e se faz rolar.
 */
export function Golf2Scene({ ballRef: ballState }: { ballRef?: React.RefObject<BallView> }) {
  const ballRef = useRef<THREE.Mesh>(null);
  const ballShown = useRef({ x: golf2Layout.ball.start.x, z: golf2Layout.ball.start.z });
  const dustRef = useRef<THREE.Points>(null);

  const { staticGeo, wireGeo } = useMemo(() => {
    const b = new StaticGeoBuilder();
    const wireVerts: number[] = [];

    for (const c of golf2Layout.colliders) {
      const h = c.look?.height ?? 3.0;
      const colorHex = GOLF2_PALETTE[(c.look?.color ?? 0) % GOLF2_PALETTE.length]!;

      if (c.kind === "wall") {
        b.addBox(c.x, h / 2, c.z, c.width, h, c.depth, "#78716c");
        // Rebordo superior em cimento
        b.addBox(c.x, h + 0.04, c.z, c.width + 0.06, 0.08, c.depth + 0.06, "#94a3b8");
        continue;
      }

      // Paredes principais
      b.addBox(c.x, h / 2, c.z, c.width, h, c.depth, colorHex);
      // Rodapé
      b.addBox(c.x, 0.18, c.z, c.width + 0.05, 0.36, c.depth + 0.05, "#334155");

      // Porta virada para a rua
      const front = c.look?.front ?? "s";
      if (front === "s") b.addBox(c.x, 0.9, c.z + c.depth / 2 + 0.02, 0.85, 1.8, 0.05, "#1e293b");
      else if (front === "n") b.addBox(c.x, 0.9, c.z - c.depth / 2 - 0.02, 0.85, 1.8, 0.05, "#1e293b");
      else if (front === "e") b.addBox(c.x + c.width / 2 + 0.02, 0.9, c.z, 0.05, 1.8, 0.85, "#1e293b");
      else b.addBox(c.x - c.width / 2 - 0.02, 0.9, c.z, 0.05, 1.8, 0.85, "#1e293b");

      // Telhado de zinco + pedras/pneus a segurar as chapas
      b.addBox(c.x, h + 0.09, c.z, c.width + 0.3, 0.12, c.depth + 0.3, "#94a3b8", 0, 0.04, 0);
      b.addBox(c.x - c.width * 0.25, h + 0.2, c.z + 0.4, 0.45, 0.14, 0.45, "#18181b");
      b.addBox(c.x + c.width * 0.22, h + 0.19, c.z - 0.4, 0.26, 0.16, 0.26, "#57534e");

      // Tanque azul ou bidão em algumas casas + antena parabólica
      if (c.kind === "house" && Math.abs(Math.round(c.x)) % 2 === 0) {
        b.addCylinder(c.x + c.width * 0.25, h + 0.52, c.z, 0.45, 0.45, 0.72, 8, "#0057B8");
      }
      if (c.kind === "house" && Math.abs(Math.round(c.z)) % 3 === 1) {
        b.addCylinder(c.x - c.width * 0.28, h + 0.45, c.z - c.depth * 0.2, 0.32, 0.08, 0.12, 7, "#e2e8f0", 0.7);
      }

      // Letreiro pintado à mão nos negócios (Cantina, Cabeleireiro, Igreja, Lava-Carros)
      if (c.look?.sign) {
        const sz = front === "n" ? c.z - c.depth / 2 - 0.05 : c.z + c.depth / 2 + 0.05;
        const sx = front === "e" ? c.x + c.width / 2 + 0.05 : c.x;
        b.addBox(sx, h - 0.35, sz, front === "e" ? 0.06 : 2.6, 0.48, front === "e" ? 2.4 : 0.06, "#facc15");
      }
    }

    // Balizas do Campo do Bairro (ferros metálicos, sem redes)
    const p = golf2Layout.pitch;
    const hw = p.width / 2;
    const gw = p.goalWidth / 2;
    for (const gx of [-hw, hw]) {
      b.addCylinder(gx, 1.1, -gw, 0.06, 0.06, 2.2, 6, "#e2e8f0");
      b.addCylinder(gx, 1.1, gw, 0.06, 0.06, 2.2, 6, "#e2e8f0");
      b.addBox(gx, 2.2, 0, 0.1, 0.1, p.goalWidth, "#e2e8f0");
    }

    // Pedras nos cantos do campo
    for (const [cx, cz] of [
      [-hw, -p.depth / 2],
      [hw, -p.depth / 2],
      [-hw, p.depth / 2],
      [hw, p.depth / 2],
    ]) {
      b.addBox(cx, 0.12, cz, 0.36, 0.22, 0.36, "#f8fafc");
    }

    // Postes de eletricidade com gambiarras (fios entre postes)
    const poles: Array<[number, number]> = golf2Layout.poles.map((p) => [p.x, p.z]);
    for (const [px, pz] of poles) {
      b.addCylinder(px, 2.6, pz, 0.09, 0.12, 5.2, 6, "#475569");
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
  }, []);

  // Pneus enterrados à volta do campo como bancos (InstancedMesh)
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

  // Partículas de poeira ao sol do meio-dia por cima do campo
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
    },
    [staticGeo, wireGeo, dustGeo],
  );

  useFrame(({ clock }, delta) => {
    if (dustRef.current) {
      dustRef.current.rotation.y = clock.getElapsedTime() * 0.04;
    }

    // Bola do servidor: interpola entre a posição anterior e a actual (chegam de 100 em 100 ms)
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
      // rolar: ângulo = distância / raio
      ballRef.current.rotation.z -= (vx * delta) / BALL_RADIUS;
      ballRef.current.rotation.x += (vz * delta) / BALL_RADIUS;
    }
  });

  return (
    <group>
      {/* Sol forte do meio-dia */}
      <hemisphereLight args={["#e0f2fe", "#9a3412", 1.15]} />
      <directionalLight position={[12, 36, 8]} intensity={1.85} color="#fffbeb" />

      {/* Terra vermelha do Golf 2 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[120, 100]} />
        <meshLambertMaterial color="#b95835" />
      </mesh>

      {/* Ruas de terra batida e estrada sul */}
      {golf2Layout.streets.map((s, i) => (
        <mesh
          key={i}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[s.x, 0.015, s.z]}
        >
          <planeGeometry args={[s.width, s.depth]} />
          <meshLambertMaterial color={s.surface === "dirt_road" ? "#8c4a2f" : "#a85233"} />
        </mesh>
      ))}

      {/* Valas abertas (70% da velocidade) com passagens de betão por cima (velocidade normal) */}
      {golf2Layout.valas.map((v) => (
        <mesh key={v.id} rotation={[-Math.PI / 2, 0, 0]} position={[v.x, 0.02, v.z]}>
          <planeGeometry args={[v.width, v.depth]} />
          <meshLambertMaterial color="#292524" />
        </mesh>
      ))}
      {golf2Layout.crossings.map((c) => (
        <mesh key={`${c.x}:${c.z}`} position={[c.x, 0.035, c.z]}>
          <boxGeometry args={[c.width, 0.06, c.depth]} />
          <meshLambertMaterial color="#94a3b8" />
        </mesh>
      ))}

      {/* Campo do Bairro (terra vermelha poeirenta, SEM relva) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <planeGeometry args={[golf2Layout.pitch.width, golf2Layout.pitch.depth]} />
        <meshLambertMaterial color="#c96e46" />
      </mesh>

      {/* Linhas de cal meio apagadas do campo */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <planeGeometry args={[0.14, golf2Layout.pitch.depth - 0.6]} />
        <meshBasicMaterial color="#f8fafc" transparent opacity={0.45} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, -golf2Layout.pitch.depth / 2 + 0.3]}>
        <planeGeometry args={[golf2Layout.pitch.width - 0.6, 0.14]} />
        <meshBasicMaterial color="#f8fafc" transparent opacity={0.4} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, golf2Layout.pitch.depth / 2 - 0.3]}>
        <planeGeometry args={[golf2Layout.pitch.width - 0.6, 0.14]} />
        <meshBasicMaterial color="#f8fafc" transparent opacity={0.4} />
      </mesh>

      {/* Bola chutável */}
      <mesh ref={ballRef} position={[golf2Layout.ball.start.x, BALL_RADIUS, golf2Layout.ball.start.z]}>
        <icosahedronGeometry args={[BALL_RADIUS, 1]} />
        <meshLambertMaterial color="#f8fafc" />
      </mesh>

      {/* Poeira no ar por cima do campo */}
      <points ref={dustRef} geometry={dustGeo}>
        <pointsMaterial color="#fed7aa" size={0.14} transparent opacity={0.55} sizeAttenuation />
      </points>

      {/* Geometria estática fundida (casas, muros, balizas, postes, tanques, antenas) */}
      {staticGeo && (
        <mesh geometry={staticGeo}>
          <meshLambertMaterial vertexColors />
        </mesh>
      )}

      {/* Fios elétricos (gambiarras) */}
      <lineSegments geometry={wireGeo}>
        <lineBasicMaterial color="#1e293b" />
      </lineSegments>

      {/* Pneus enterrados como bancos à volta do campo */}
      <instancedMesh ref={tireBenchRef} args={[undefined, undefined, benchPositions.length]}>
        <torusGeometry args={[0.38, 0.14, 6, 10]} />
        <meshLambertMaterial color="#18181b" />
      </instancedMesh>
    </group>
  );
}
