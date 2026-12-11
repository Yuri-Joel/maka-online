"use client";

import { useGLTF } from "@react-three/drei";
import {
  MAP,
  MAP_BOUNDS,
  WATER_QUEUE_OBSTACLES,
  type Obstacle,
} from "@maka/shared";
import { Suspense, useMemo } from "react";

/**
 * Candongueiro: carrinha "van" do Car Kit do Kenney (CC0), com a paleta pintada de azul-céu
 * (public/models/vehicles/Textures/colormap-candongueiro.png). Modelo original: 1,5 (X) × 1,35 (Y) × 2,75 (Z), frente em +Z.
 */
const CANDONGUEIRO_URL = "/models/vehicles/candongueiro.glb";
const VAN_SIZE = { width: 1.5, length: 2.75 };

function CandongueiroModel({ obs }: { obs: Obstacle }) {
  const { scene } = useGLTF(CANDONGUEIRO_URL);
  const model = useMemo(() => scene.clone(true), [scene]);
  // O obstáculo é comprido em X: roda 90° para o comprimento do modelo (Z local) ficar em X,
  // e escala para ocupar o mesmo rectângulo que a colisão do servidor.
  return (
    <primitive
      object={model}
      position={[obs.x, 0, obs.z]}
      rotation={[0, Math.PI / 2, 0]}
      scale={[obs.depth / VAN_SIZE.width, 1.6, obs.width / VAN_SIZE.length]}
    />
  );
}
useGLTF.preload(CANDONGUEIRO_URL);

function ObstacleMesh({ obs }: { obs: Obstacle }) {
  switch (obs.kind) {
    case "candongueiro":
      return (
        <Suspense fallback={<CandongueiroBoxes obs={obs} />}>
          <CandongueiroModel obs={obs} />
        </Suspense>
      );

    case "tank":
      return (
        <group position={[obs.x, 0, obs.z]}>
          {/* Base / estrutura metálica */}
          <mesh position={[0, 1.0, 0]}>
            <boxGeometry args={[obs.width * 0.85, 2.0, obs.depth * 0.85]} />
            <meshLambertMaterial color="#475569" />
          </mesh>
          {/* Reservatório de água azul */}
          <mesh position={[0, 2.75, 0]}>
            <boxGeometry args={[obs.width, 1.5, obs.depth]} />
            <meshLambertMaterial color="#0057B8" />
          </mesh>
          {/* Torneira / bica frontal */}
          <mesh position={[0, 0.45, obs.depth * 0.48]}>
            <boxGeometry args={[0.9, 0.14, 0.35]} />
            <meshLambertMaterial color="#38BDF8" />
          </mesh>
        </group>
      );

    case "jerrycan":
      return (
        <group position={[obs.x, 0, obs.z]}>
          <mesh position={[0, 0.42, 0]}>
            <boxGeometry args={[obs.width, 0.84, obs.depth]} />
            <meshLambertMaterial color="#FFD100" />
          </mesh>
          <mesh position={[0, 0.9, 0]}>
            <boxGeometry args={[obs.width * 0.35, 0.14, obs.depth * 0.35]} />
            <meshLambertMaterial color="#E11D48" />
          </mesh>
        </group>
      );

    case "barraca":
      return (
        <group position={[obs.x, 0, obs.z]}>
          <mesh position={[0, 1.35, 0]}>
            <boxGeometry args={[obs.width, 2.7, obs.depth]} />
            <meshLambertMaterial color="#F8FAFC" />
          </mesh>
          {/* Telhado inclinado simples */}
          <mesh position={[0, 2.85, 0]}>
            <boxGeometry args={[obs.width + 0.4, 0.25, obs.depth + 0.4]} />
            <meshLambertMaterial color="#E11D48" />
          </mesh>
        </group>
      );

    case "tree":
      return (
        <group position={[obs.x, 0, obs.z]}>
          <mesh position={[0, 1.1, 0]}>
            <cylinderGeometry args={[0.25, 0.35, 2.2, 8]} />
            <meshLambertMaterial color="#78350F" />
          </mesh>
          <mesh position={[0, 2.8, 0]}>
            <coneGeometry args={[1.5, 2.2, 7]} />
            <meshLambertMaterial color="#15803D" />
          </mesh>
        </group>
      );

    case "wall":
    default:
      return (
        <mesh position={[obs.x, 0.65, obs.z]}>
          <boxGeometry args={[obs.width, 1.3, obs.depth]} />
          <meshLambertMaterial color="#94A3B8" />
        </mesh>
      );
  }
}

/** Versão em caixas, mostrada enquanto o modelo carrega. */
function CandongueiroBoxes({ obs }: { obs: Obstacle }) {
  const h = 2.3;
      return (
        <group position={[obs.x, 0, obs.z]}>
          {/* Carroçaria azul inferior */}
          <mesh position={[0, h * 0.35, 0]}>
            <boxGeometry args={[obs.width, h * 0.5, obs.depth]} />
            <meshLambertMaterial color="#0057B8" />
          </mesh>
          {/* Teto branco */}
          <mesh position={[0, h * 0.76, 0]}>
            <boxGeometry args={[obs.width * 0.96, h * 0.36, obs.depth * 0.94]} />
            <meshLambertMaterial color="#F8FAFC" />
          </mesh>
          {/* Faixa amarela */}
          <mesh position={[0, h * 0.58, 0]}>
            <boxGeometry args={[obs.width * 1.01, 0.14, obs.depth * 1.01]} />
            <meshLambertMaterial color="#FFD100" />
          </mesh>
          {/* 4 rodas */}
          {[
            [-obs.width * 0.32, obs.depth * 0.45],
            [obs.width * 0.32, obs.depth * 0.45],
            [-obs.width * 0.32, -obs.depth * 0.45],
            [obs.width * 0.32, -obs.depth * 0.45],
          ].map(([wx, wz], idx) => (
            <mesh
              key={idx}
              position={[wx, 0.28, wz]}
              rotation={[Math.PI / 2, 0, 0]}
            >
              <cylinderGeometry args={[0.3, 0.3, 0.25, 10]} />
              <meshLambertMaterial color="#0F172A" />
            </mesh>
          ))}
        </group>
      );
}

export function FilaDaAguaScene() {
  return (
    <group>
      {/* Luz ambiente quente + sol angolano (sem sombras pesadas para Android barato) */}
      <hemisphereLight args={["#BAE6FD", "#B45309", 1.1]} />
      <directionalLight position={[14, 22, 12]} intensity={1.3} color="#FFFBEB" />

      {/* Chão principal (terra batida) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[MAP.width, MAP.depth]} />
        <meshLambertMaterial color="#C89B6E" />
      </mesh>

      {/* Estrada asfaltada na zona sul */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 7.5]}>
        <planeGeometry args={[MAP.width, 6.2]} />
        <meshLambertMaterial color="#334155" />
      </mesh>

      {/* Linha amarela da estrada */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 7.5]}>
        <planeGeometry args={[MAP.width - 2, 0.2]} />
        <meshBasicMaterial color="#FFD100" />
      </mesh>

      {/* Zona marcada da fila da água */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, -3.2]}>
        <planeGeometry args={[3.4, 7.5]} />
        <meshLambertMaterial color="#E2E8F0" />
      </mesh>

      {/* Limites visuais do mapa */}
      <mesh position={[0, 0.2, MAP_BOUNDS.minZ]}>
        <boxGeometry args={[MAP.width, 0.4, 0.25]} />
        <meshLambertMaterial color="#0057B8" />
      </mesh>
      <mesh position={[0, 0.2, MAP_BOUNDS.maxZ]}>
        <boxGeometry args={[MAP.width, 0.4, 0.25]} />
        <meshLambertMaterial color="#0057B8" />
      </mesh>
      <mesh position={[MAP_BOUNDS.minX, 0.2, 0]}>
        <boxGeometry args={[0.25, 0.4, MAP.depth]} />
        <meshLambertMaterial color="#0057B8" />
      </mesh>
      <mesh position={[MAP_BOUNDS.maxX, 0.2, 0]}>
        <boxGeometry args={[0.25, 0.4, MAP.depth]} />
        <meshLambertMaterial color="#0057B8" />
      </mesh>

      {/* Obstáculos lidos diretamente de WATER_QUEUE_OBSTACLES (@maka/shared) */}
      {WATER_QUEUE_OBSTACLES.map((obs) => (
        <ObstacleMesh key={obs.id} obs={obs} />
      ))}
    </group>
  );
}
