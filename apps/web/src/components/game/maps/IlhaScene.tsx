"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { ILHA_LAYOUT as ilhaLayout, ILHA_MAP, terrainSpeedFactor } from "@maka/shared";
import { StaticGeoBuilder } from "./geoMerge";

export const ILHA_SKY = "#ff9e64";

const HOUSE_PALETTE = [
  "#f4f1ea",
  "#3b82f6",
  "#f59e0b",
  "#14b8a6",
  "#ef4444",
  "#ec4899",
  "#8b5cf6",
];

const UMBRELLA_COLORS = ["#ef4444", "#facc15", "#0ea5e9", "#22c55e", "#f97316"];

/**
 * Ilha de Luanda: faixa costeira entre a praia e a baía ao pôr-do-sol.
 * Geometria estática fundida + InstancedMesh para manter < 60k tris e < 40 draw calls.
 * Colisores, água e pontos vêm de @maka/shared (ILHA_LAYOUT): o mesmo que o servidor usa.
 */
const WATER = ilhaLayout.shallowWater;
/** o mar fundo começa no limite do mapa */
const DEEP_Z = ilhaLayout.bounds.maxZ;
export function IlhaScene({
  targetRef,
}: {
  targetRef?: React.RefObject<{ x: number; z: number } | null>;
}) {
  const roofRefs = useRef<Array<THREE.Group | null>>([]);
  const splashRef = useRef<THREE.Mesh>(null);
  const waterWaveRef = useRef<THREE.Mesh>(null);

  const staticGeo = useMemo(() => {
    const b = new StaticGeoBuilder();

    for (const c of ilhaLayout.colliders) {
      const h = c.look?.height ?? 3.0;
      const colorHex = HOUSE_PALETTE[(c.look?.color ?? 0) % HOUSE_PALETTE.length]!;

      if (c.kind === "house" || c.kind === "kiosk") {
        // Paredes coloridas
        b.addBox(c.x, h / 2, c.z, c.width, h, c.depth, colorHex);
        // Rodapé escuro
        b.addBox(c.x, 0.2, c.z, c.width + 0.04, 0.4, c.depth + 0.04, "#334155");
        // Porta virada para a rua (sul)
        b.addBox(c.x, 0.95, c.z + c.depth / 2 + 0.02, 0.85, 1.85, 0.05, "#1e293b");
        // Telhado de zinco
        b.addBox(c.x, h + 0.1, c.z, c.width + 0.35, 0.14, c.depth + 0.35, "#94a3b8", 0, 0.05, 0);
      } else if (c.kind === "wall") {
        b.addBox(c.x, h / 2, c.z, c.width, h, c.depth, colorHex);
      } else if (c.kind === "barraca") {
        // Balcão de madeira do bar de praia
        b.addBox(c.x, 0.55, c.z, c.width, 1.1, c.depth, "#92400e");
        b.addBox(c.x, 1.12, c.z, c.width + 0.16, 0.08, c.depth + 0.16, "#fde68a");
      } else if (c.kind === "boat") {
        // Chata de pesca na areia
        b.addBox(c.x, 0.35, c.z, c.width * 0.78, 0.65, c.depth, "#0284c7");
        b.addBox(c.x - c.width * 0.42, 0.42, c.z, c.width * 0.22, 0.55, c.depth * 0.72, "#f8fafc", 0.15);
        b.addBox(c.x + c.width * 0.42, 0.42, c.z, c.width * 0.22, 0.55, c.depth * 0.72, "#facc15", -0.15);
        // Bancos internos e redes
        b.addBox(c.x - 0.6, 0.58, c.z, 0.35, 0.1, c.depth * 0.85, "#78350f");
        b.addBox(c.x + 0.6, 0.58, c.z, 0.35, 0.1, c.depth * 0.85, "#78350f");
        b.addCylinder(c.x - 1.4, 0.22, c.z + 1.0, 0.22, 0.18, 0.4, 7, "#ef4444"); // balde
      } else if (c.kind === "tree") {
        // Tronco de coqueiro segmentado
        b.addCylinder(c.x, 1.2, c.z, 0.18, 0.28, 2.4, 7, "#78350f", 0, 0, 0.06);
        b.addCylinder(c.x + 0.12, 3.2, c.z, 0.13, 0.18, 2.0, 7, "#92400e", 0, 0, -0.05);
        // Copa de palmeira (folhas em estrela)
        for (let a = 0; a < 5; a++) {
          const ang = (a / 5) * Math.PI * 2;
          b.addBox(
            c.x + 0.1 + Math.cos(ang) * 1.1,
            4.15,
            c.z + Math.sin(ang) * 1.1,
            2.1,
            0.09,
            0.55,
            "#15803d",
            -ang,
            0,
            -0.25,
          );
        }
      }
    }

    // Postes das barracas de praia (colunas de madeira dos roofFadeZones)
    for (const rz of ilhaLayout.roofFadeZones) {
      const hw = rz.width / 2 - 0.25;
      const hd = rz.depth / 2 - 0.25;
      for (const [px, pz] of [
        [rz.x - hw, rz.z - hd],
        [rz.x + hw, rz.z - hd],
        [rz.x - hw, rz.z + hd],
        [rz.x + hw, rz.z + hd],
      ]) {
        b.addCylinder(px, rz.roofY / 2, pz, 0.1, 0.11, rz.roofY, 6, "#78350f");
      }
    }

    return b.build();
  }, []);

  // InstancedMesh para guarda-sóis, mesas e cadeiras de plástico na praia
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
          col.set("#f8fafc");
          chairRef.current!.setColorAt(ci, col);
          ci++;
        }
      });
      chairRef.current.instanceMatrix.needsUpdate = true;
      if (chairRef.current.instanceColor) chairRef.current.instanceColor.needsUpdate = true;
    }
  }, [beachProps]);

  useEffect(() => () => staticGeo?.dispose(), [staticGeo]);

  useFrame(({ clock }, delta) => {
    const player = targetRef?.current;
    const t = clock.getElapsedTime();

    // Ondulação suave da água rasa
    if (waterWaveRef.current) {
      waterWaveRef.current.position.z = WATER.z + Math.sin(t * 1.4) * 0.22;
    }

    // Fade do telhado das barracas de praia quando o jogador entra por baixo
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

    // Pequeno splash aos pés na água rasa (a mesma regra que abranda: terrainSpeedFactor)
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
      {/* Luz de fim de tarde / pôr-do-sol quente */}
      <hemisphereLight args={["#fdba74", "#7c2d12", 1.05]} />
      <directionalLight position={[-35, 16, 18]} intensity={1.75} color="#fed7aa" />

      {/* Areia da praia + terra do musseque */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[120, 68]} />
        <meshLambertMaterial color="#e7c697" />
      </mesh>

      {/* Zona interior (terra batida mais escura a norte da estrada) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, -11]}>
        <planeGeometry args={[120, 17]} />
        <meshLambertMaterial color="#c07b50" />
      </mesh>

      {/* Estrada de asfalto no meio da Ilha */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <planeGeometry args={[120, 5.5]} />
        <meshLambertMaterial color="#334155" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <planeGeometry args={[110, 0.22]} />
        <meshBasicMaterial color="#facc15" />
      </mesh>

      {/* Água rasa (abranda para 60%) */}
      <mesh ref={waterWaveRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, WATER.z]}>
        <planeGeometry args={[120, WATER.depth]} />
        <meshLambertMaterial color="#38bdf8" transparent opacity={0.78} />
      </mesh>

      {/* Mar fundo (limite do mapa) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, DEEP_Z + 8]}>
        <planeGeometry args={[120, 16]} />
        <meshLambertMaterial color="#0369a1" />
      </mesh>

      {/* Splash nos pés quando o jogador entra na água rasa */}
      <mesh ref={splashRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.35, 0.55, 14]} />
        <meshBasicMaterial color="#e0f2fe" transparent opacity={0.85} />
      </mesh>

      {/* Geometria estática fundida (casas, quiosques, chatas, coqueiros, balcões) */}
      {staticGeo && (
        <mesh geometry={staticGeo}>
          <meshLambertMaterial vertexColors />
        </mesh>
      )}

      {/* Telhados das barracas de praia com fade-out quando o jogador está por baixo */}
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
            <meshLambertMaterial color="#cbd5e1" />
          </mesh>
          <mesh position={[0, 0.11, 0]}>
            <boxGeometry args={[rz.width + 0.15, 0.06, 0.35]} />
            <meshBasicMaterial color="#0057B8" />
          </mesh>
        </group>
      ))}

      {/* Guarda-sóis instanciados */}
      <instancedMesh ref={umbrellaRef} args={[undefined, undefined, beachProps.length]}>
        <coneGeometry args={[1.35, 0.55, 7]} />
        <meshLambertMaterial />
      </instancedMesh>
      <instancedMesh ref={umbrellaPoleRef} args={[undefined, undefined, beachProps.length]}>
        <cylinderGeometry args={[0.04, 0.04, 2.2, 5]} />
        <meshLambertMaterial color="#78350f" />
      </instancedMesh>

      {/* Cadeiras de plástico instanciadas */}
      <instancedMesh ref={chairRef} args={[undefined, undefined, beachProps.length * 2]}>
        <boxGeometry args={[0.5, 0.52, 0.5]} />
        <meshLambertMaterial />
      </instancedMesh>
    </group>
  );
}
