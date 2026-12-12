"use client";

/**
 * Efeitos dos objectos atirados (tom de desenho animado, sem sangue):
 *  - ThrownItems: os projécteis a voar (catana, pau, tábua e bidão a rodar; pedra e faca com rasto);
 *  - ThrowCharge: arco no chão enquanto se carrega o Q (até onde vai cair);
 *  - PowBursts: "POW!" com estrelas onde acertou;
 *  - GlassShards: cacos da garrafa partida no chão.
 * Tudo anda no useFrame a ler refs e lojas (sem estado React por frame).
 */
import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import { ITEMS, THROW_CHARGE_MS, throwAim, throwRange, type AimCandidate, type ItemKind, type RectLike } from "@maka/shared";
import { WeaponMesh } from "@/components/game/WeaponProp";
import { POW_LIFE_MS, SHARD_LIFE_MS, livePows, liveShards } from "@/lib/fx";
import { flyingPos, projectileStore } from "@/lib/projectiles";

const FLY_HEIGHT = 1.1;

function FlyingItemView({ id }: { id: number }) {
  const root = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const f = projectileStore.get(id);
  useFrame(() => {
    const g = root.current;
    const cur = projectileStore.get(id);
    if (!g || !cur) return;
    const now = performance.now();
    const p = flyingPos(cur, now);
    // arco baixo; depois de ressaltar vai rente ao chão
    const h = cur.bounced ? 0.25 + 0.3 * Math.sin(Math.PI * p.frac) : FLY_HEIGHT + 0.45 * Math.sin(Math.PI * p.frac);
    g.position.set(p.x, h, p.z);
    g.rotation.y = Math.atan2(cur.dx, cur.dz);
    if (spin.current && ITEMS[cur.item].thrown.spin) spin.current.rotation.x = ((now - cur.t0) / 1000) * 18;
  });
  if (!f) return null;
  const spec = ITEMS[f.item].thrown;
  return (
    <group ref={root}>
      {/* deitado ao longo da direcção (os modelos estão em pé, em Y) */}
      <group ref={spin}>
        <group rotation={[Math.PI / 2, 0, 0]} position={[0, 0, f.item === "faca" ? 0 : -0.3]} scale={1.4}>
          <WeaponMesh kind={f.item} />
        </group>
      </group>
      {spec.trail && (
        <mesh position={[0, 0, -0.75]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.09, 1.3]} />
          <meshBasicMaterial color="#fff7cc" transparent opacity={0.55} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

export function ThrownItems() {
  const ids = useSyncExternalStore(projectileStore.subscribe, projectileStore.ids, projectileStore.ids);
  return (
    <>
      {ids.map((id) => (
        <FlyingItemView key={id} id={id} />
      ))}
    </>
  );
}

/**
 * Indicador de carga: uma faixa do jogador até onde o objecto vai cair e um anel no ponto de queda.
 * chargeStart: performance.now() em que o Q foi carregado (null = não está a carregar).
 */
export function ThrowCharge({
  chargeStart,
  stateRef,
  itemRef,
  obstacles = [],
  getEnemies,
}: {
  chargeStart: React.RefObject<number | null>;
  stateRef: React.RefObject<{ x: number; z: number; dir: number }>;
  itemRef: React.RefObject<ItemKind | "">;
  /** paredes (a ajuda não aponta através delas) */
  obstacles?: readonly RectLike[];
  /** inimigos à vista, para a linha encaixar no alvo da ajuda (a mesma regra do servidor) */
  getEnemies?: () => AimCandidate[];
}) {
  const root = useRef<THREE.Group>(null);
  const strip = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const mats = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  useFrame(() => {
    const g = root.current;
    const t0 = chargeStart.current;
    const item = itemRef.current;
    if (!g) return;
    if (t0 === null || !item) {
      g.visible = false;
      return;
    }
    const charge = Math.min(1, (performance.now() - t0) / THROW_CHARGE_MS);
    let range = throwRange(item, charge);
    const s = stateRef.current;
    // a mesma ajuda do servidor: se houver alvo, a linha encaixa nele (até onde ele está, se a carga lá chegar)
    const enemies = getEnemies?.() ?? [];
    const aim = throwAim(s, s.dir, item, enemies, obstacles);
    const locked = aim.targetId !== null;
    if (locked) {
      const e = enemies.find((c) => c.id === aim.targetId);
      if (e) range = Math.min(range, Math.hypot(e.x - s.x, e.z - s.z));
    }
    g.visible = true;
    g.position.set(s.x, 0.06, s.z);
    g.rotation.y = aim.dir;
    if (strip.current) {
      strip.current.scale.set(1, range, 1);
      strip.current.position.set(0, 0, range / 2);
    }
    if (ring.current) ring.current.position.set(0, 0, range);
    for (const m of mats.current) {
      if (!m) continue;
      m.opacity = 0.35 + 0.5 * charge;
      m.color.set(locked ? "#ff3b30" : charge >= 1 ? "#ff7a00" : "#ffd100");
    }
  });
  return (
    <group ref={root} visible={false} renderOrder={18}>
      {[0, 1].map((k) => (
        <mesh key={k} ref={k === 0 ? strip : ring} rotation={[-Math.PI / 2, 0, 0]} renderOrder={18}>
          {k === 0 ? <planeGeometry args={[0.14, 1]} /> : <ringGeometry args={[0.38, 0.55, 20]} />}
          <meshBasicMaterial
            ref={(m) => {
              mats.current[k] = m;
            }}
            color="#ffd100"
            transparent
            opacity={0.6}
            depthWrite={false}
            depthTest={false}
          />
        </mesh>
      ))}
    </group>
  );
}

const POW_POOL = 6;
type TroikaText = THREE.Mesh & { text: string; sync: () => void; fillOpacity: number; outlineOpacity: number };

/** Estrela de 5 pontas (para o "POW" e as estrelinhas à volta). */
function starGeometry(outer: number, inner: number, points = 5) {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ShapeGeometry(shape);
}

export function PowBursts() {
  const groups = useRef<Array<THREE.Group | null>>([]);
  const texts = useRef<Array<TroikaText | null>>([]);
  const stars = useRef<Array<THREE.Group | null>>([]);
  const shown = useRef<number[]>(Array(POW_POOL).fill(-1));
  const geo = useMemo(() => ({ burst: starGeometry(0.75, 0.42, 9), star: starGeometry(0.12, 0.05) }), []);
  useFrame(() => {
    const now = performance.now();
    const list = livePows(now).slice(-POW_POOL);
    for (let i = 0; i < POW_POOL; i++) {
      const g = groups.current[i];
      const t = texts.current[i];
      const n = list[i];
      if (!g || !t) continue;
      if (!n) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      const age = (now - n.t0) / POW_LIFE_MS;
      g.position.set(n.x, 1.7 + age * 0.4, n.z);
      // salta (escala grande e depressa) e encolhe no fim
      g.scale.setScalar(age < 0.15 ? 0.4 + (age / 0.15) * 0.8 : 1.2 - Math.max(0, age - 0.7) * 2.5);
      if (shown.current[i] !== n.id) {
        shown.current[i] = n.id;
        t.text = n.text;
        t.sync();
      }
      const st = stars.current[i];
      if (st) st.rotation.z = age * 5;
    }
  });
  return (
    <>
      {Array.from({ length: POW_POOL }, (_, i) => (
        <group
          key={i}
          visible={false}
          ref={(el) => {
            groups.current[i] = el;
          }}
        >
          <Billboard>
            <mesh geometry={geo.burst} renderOrder={26}>
              <meshBasicMaterial color="#ffd100" depthTest={false} transparent />
            </mesh>
            <Text
              ref={(el: unknown) => {
                texts.current[i] = el as TroikaText | null;
              }}
              position={[0, 0, 0.01]}
              fontSize={0.42}
              fontWeight={900}
              color="#e11d48"
              outlineWidth={0.05}
              outlineColor="#071933"
              renderOrder={27}
              material-depthTest={false}
            >
              POW!
            </Text>
            {/* estrelinhas a girar à volta */}
            <group
              ref={(el) => {
                stars.current[i] = el;
              }}
            >
              {[0, 1, 2].map((k) => (
                <mesh key={k} geometry={geo.star} position={[Math.cos((k * 2 * Math.PI) / 3) * 0.95, Math.sin((k * 2 * Math.PI) / 3) * 0.95, 0.02]} renderOrder={27}>
                  <meshBasicMaterial color="#fff7cc" depthTest={false} transparent />
                </mesh>
              ))}
            </group>
          </Billboard>
        </group>
      ))}
    </>
  );
}

const SHARD_POOL = 8;

/** Cacos verdes da garrafa no chão, a desaparecer devagar. */
export function GlassShards() {
  const groups = useRef<Array<THREE.Group | null>>([]);
  const geo = useMemo(() => new THREE.CircleGeometry(0.09, 3), []);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#4ade80", transparent: true, opacity: 0.85, depthWrite: false }), []);
  const layout = useMemo(() => {
    const r = (k: number) => ((Math.sin(k * 91.7) * 43758.5453) % 1 + 1) % 1;
    return Array.from({ length: 7 }, (_, k) => ({ x: (r(k) - 0.5) * 0.9, z: (r(k + 11) - 0.5) * 0.9, rot: r(k + 23) * 6, s: 0.6 + r(k + 37) }));
  }, []);
  useFrame(() => {
    const now = performance.now();
    const list = liveShards(now).slice(-SHARD_POOL);
    for (let i = 0; i < SHARD_POOL; i++) {
      const g = groups.current[i];
      if (!g) continue;
      const n = list[i];
      g.visible = !!n;
      if (!n) continue;
      g.position.set(n.x, 0.05, n.z);
      const age = (now - n.t0) / SHARD_LIFE_MS;
      g.scale.setScalar(age > 0.8 ? 1 - (age - 0.8) * 5 : 1);
    }
  });
  return (
    <>
      {Array.from({ length: SHARD_POOL }, (_, i) => (
        <group
          key={i}
          visible={false}
          ref={(el) => {
            groups.current[i] = el;
          }}
        >
          {layout.map((l, k) => (
            <mesh key={k} geometry={geo} material={mat} position={[l.x, 0, l.z]} rotation={[-Math.PI / 2, 0, l.rot]} scale={l.s} />
          ))}
        </group>
      ))}
    </>
  );
}
