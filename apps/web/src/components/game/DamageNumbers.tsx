"use client";

/**
 * Números de dano a subir por cima de quem levou o golpe. Um conjunto fixo de textos reutilizados
 * (sem re-render do React por golpe): o useFrame atribui cada número vivo a um texto livre.
 */
import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type * as THREE from "three";
import { DAMAGE_NUMBER_LIFE_MS, liveNumbers } from "@/lib/fx";

const POOL = 10;

type TroikaText = THREE.Mesh & { text: string; color: string; sync: () => void; fillOpacity: number; outlineOpacity: number };

export function DamageNumbers() {
  const groups = useRef<Array<THREE.Group | null>>([]);
  const texts = useRef<Array<TroikaText | null>>([]);
  const shown = useRef<number[]>(Array(POOL).fill(-1));

  useFrame(() => {
    const now = performance.now();
    const list = liveNumbers(now).slice(-POOL);
    for (let i = 0; i < POOL; i++) {
      const g = groups.current[i];
      const t = texts.current[i];
      if (!g || !t) continue;
      const n = list[i];
      if (!n) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      const age = (now - n.t0) / DAMAGE_NUMBER_LIFE_MS;
      g.position.set(n.x, 2.1 + age * 1.1, n.z);
      const s = age < 0.15 ? 0.6 + (age / 0.15) * 0.6 : 1.2 - (age - 0.15) * 0.4;
      g.scale.setScalar(s);
      if (shown.current[i] !== n.id) {
        shown.current[i] = n.id;
        t.text = n.text;
        t.color = n.color;
        t.sync();
      }
      t.fillOpacity = t.outlineOpacity = age > 0.6 ? 1 - (age - 0.6) / 0.4 : 1;
    }
  });

  return (
    <>
      {Array.from({ length: POOL }, (_, i) => (
        <group
          key={i}
          visible={false}
          ref={(el) => {
            groups.current[i] = el;
          }}
        >
          <Billboard>
            <Text
              ref={(el: unknown) => {
                texts.current[i] = el as TroikaText | null;
              }}
              fontSize={0.42}
              fontWeight={900}
              outlineWidth={0.05}
              outlineColor="#071933"
              anchorX="center"
              anchorY="middle"
              renderOrder={30}
              material-depthTest={false}
            >
              {" "}
            </Text>
          </Billboard>
        </group>
      ))}
    </>
  );
}
