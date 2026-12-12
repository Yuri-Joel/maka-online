/**
 * Mapa "Bairro": musseque de Luanda em grelha, inspirado no mapa de satélite do Yuri.
 * Ruas de terra (5 m), becos (1,6 m) entre casas, poças de lama, uma praça com uma mangueira,
 * uma estrada de terra com carros (norte-sul) e a avenida de asfalto com trânsito (este-oeste).
 *
 * É gerado por código com uma semente fixa: o servidor e o cliente obtêm exactamente o mesmo bairro.
 * Colisão só com rectângulos alinhados aos eixos (como o resto do motor).
 *
 *        x: -48 ........................................................ 48
 *  z -36  ┌ casas ───────────────────────────────────────────────────────┐
 *         │══════════════ rua S1 (z -27) ══════════════════════════║    │
 *         │ casas │T1│ casas │T2│ casas │T3│ casas │T4│ casas ║ E ║ c  │
 *         │══════════════ rua S2 (z -8) ═══════════════════════║ S ║    │
 *         │ casas │  │ casas │  │ PRAÇA │  │ casas │  │ casas ║ T ║ c  │
 *         │══════════════ rua S3 (z 11) ═══════════════════════║ R ║    │
 *         │ casas viradas para a avenida                       ║   ║    │
 *  z 36   │▓▓▓▓▓▓▓▓▓▓▓▓▓ AVENIDA DE ASFALTO (z 28) ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│
 */
import type { Obstacle } from "../constants";
import type { Lane, MapDef, Point, Rect, StreetVisual } from "./types";
import { BAIRRO_ITEM_COUNTS, layoutItems } from "../itemSpawns";

const W = 96;
const D = 72;
const BOUNDS = { minX: -W / 2, maxX: W / 2, minZ: -D / 2, maxZ: D / 2 } as const;

/** Ruas que correm ao longo de X (centro em z, largura). */
const X_STREETS = [
  { z: -27, w: 5, surface: "dirt" as const },
  { z: -8, w: 5, surface: "dirt" as const },
  { z: 11, w: 5, surface: "dirt" as const },
  { z: 28, w: 9, surface: "asphalt" as const }, // avenida
];
/** Ruas que correm ao longo de Z (centro em x, largura). Param na avenida. */
const Z_STREETS = [
  { x: -38, w: 5, surface: "dirt" as const },
  { x: -18, w: 5, surface: "dirt" as const },
  { x: 2, w: 5, surface: "dirt" as const },
  { x: 17, w: 4, surface: "dirt" as const },
  { x: 31, w: 7, surface: "dirt_road" as const }, // estrada de terra com carros
];
const AVENUE = X_STREETS[3]!;
const DIRT_ROAD = Z_STREETS[4]!;

/** A praça ocupa o quarteirão entre T2/T3 e S2/S3. */
const PLAZA: Rect = { x: -8, z: 1.5, width: 15, depth: 14 };
/** Candongueiro parado (avariado) na borda leste da praça. */
const PARKED_VAN: Point = { x: -1.8, z: 1.5 };

/** PRNG determinístico (mulberry32): devolve números em [0, 1). */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Intervalos livres entre ruas (ao longo de um eixo). */
function gaps(min: number, max: number, streets: Array<{ c: number; w: number }>): Array<[number, number]> {
  const sorted = [...streets].sort((a, b) => a.c - b.c);
  const out: Array<[number, number]> = [];
  let cur = min;
  for (const s of sorted) {
    const a = s.c - s.w / 2;
    if (a > cur) out.push([cur, a]);
    cur = Math.max(cur, s.c + s.w / 2);
  }
  if (cur < max) out.push([cur, max]);
  return out;
}

function overlaps(a: Rect, b: Rect, pad = 0): boolean {
  return (
    Math.abs(a.x - b.x) * 2 < a.width + b.width + pad * 2 &&
    Math.abs(a.z - b.z) * 2 < a.depth + b.depth + pad * 2
  );
}

function buildBairro(): MapDef {
  const r = makeRng(0x4d414b41); // "MAKA"
  const obstacles: Obstacle[] = [];
  let n = 0;

  const xs = gaps(BOUNDS.minX, BOUNDS.maxX, Z_STREETS.map((s) => ({ c: s.x, w: s.w })));
  const SETBACK = 0.5; // passeio de terra entre a rua e a parede
  const BECO = 1.6;

  for (const [x0, x1] of xs) {
    // as ruas ao longo de Z param na avenida, mas a avenida corta tudo
    const zs = gaps(BOUNDS.minZ, BOUNDS.maxZ, X_STREETS.map((s) => ({ c: s.z, w: s.w })));
    for (const [z0, z1] of zs) {
      const block: Rect = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, width: x1 - x0, depth: z1 - z0 };
      if (overlaps(block, PLAZA)) continue;
      // a sul da avenida: só quiosques no passeio
      if (z0 >= AVENUE.z) {
        for (let x = x0 + 4; x < x1 - 4; x += 9 + r() * 8) {
          if (r() < 0.55) {
            obstacles.push({
              id: `kiosk-${n++}`,
              kind: "kiosk",
              x,
              z: (z0 + z1) / 2 + 0.3,
              width: 2.6,
              depth: 1.8,
              look: { height: 2.4, color: Math.floor(r() * 8), roof: "zinc", front: "n", seed: r() },
            });
          }
        }
        continue;
      }

      const bx0 = x0 + SETBACK;
      const bx1 = x1 - SETBACK;
      const bz0 = z0 + SETBACK;
      const bz1 = z1 - SETBACK;
      // quarteirões fundos têm duas filas de casas (costas com costas), às vezes com um beco ao meio
      const rows: Array<[number, number, "n" | "s"]> = [];
      if (bz1 - bz0 >= 8.5) {
        const mid = (bz0 + bz1) / 2;
        const gap = r() < 0.5 ? BECO / 2 : 0;
        rows.push([bz0, mid - gap, "n"], [mid + gap, bz1, "s"]);
      } else {
        rows.push([bz0, bz1, (z0 + z1) / 2 > 20 ? "s" : "n"]);
      }

      for (const [rz0, rz1, front] of rows) {
        let x = bx0;
        while (x < bx1 - 2.5) {
          let w = 3.5 + r() * 3;
          if (bx1 - (x + w) < 3) w = bx1 - x; // não deixar sobras pequenas
          // às vezes um quintal (casa menos funda, com muro) para dar variedade à frente da rua
          const shallow = r() < 0.25 ? Math.min(2.5, (rz1 - rz0) * 0.3) : 0;
          const hz0 = front === "n" ? rz0 + shallow : rz0;
          const hz1 = front === "s" ? rz1 - shallow : rz1;
          const twoFloors = r() < 0.12;
          obstacles.push({
            id: `house-${n++}`,
            kind: "house",
            x: x + w / 2,
            z: (hz0 + hz1) / 2,
            width: w,
            depth: hz1 - hz0,
            look: {
              height: twoFloors ? 5.6 : 2.6 + r() * 0.9,
              color: Math.floor(r() * 12),
              roof: twoFloors || r() < 0.2 ? "slab" : "zinc",
              front,
              seed: r(),
            },
          });
          x += w;
          if (r() < 0.3) x += BECO; // beco entre casas
        }
      }
    }
  }

  // Praça: mangueira grande e duas bancadas de venda
  const trees: Point[] = [{ x: -13, z: -1 }];
  obstacles.push(
    { id: "plaza-tree", kind: "tree", x: -13, z: -1, width: 1.4, depth: 1.4 },
    { id: "stall-1", kind: "stall", x: -8, z: 7.5, width: 2.4, depth: 1.2, look: { color: 2, seed: 0.3 } },
    { id: "stall-2", kind: "stall", x: -8, z: -4.8, width: 2.4, depth: 1.2, look: { color: 6, seed: 0.7 } },
    // candongueiro avariado, parado na borda leste da praça (nas partidas especiais tem uma pistola em cima)
    { id: "parked-candongueiro", kind: "candongueiro", x: PARKED_VAN.x, z: PARKED_VAN.z, width: 1.5, depth: 2.8 },
  );

  // Poças de lama nas ruas de terra (nunca no asfalto)
  const mud: Rect[] = [];
  for (const s of X_STREETS.slice(0, 3)) {
    for (let i = 0; i < 3; i++) {
      mud.push({ x: BOUNDS.minX + 6 + r() * (W - 12), z: s.z + (r() - 0.5) * 2, width: 2 + r() * 3, depth: 1.5 + r() * 2 });
    }
  }
  for (const s of Z_STREETS) {
    mud.push({ x: s.x + (r() - 0.5) * 1.5, z: BOUNDS.minZ + 8 + r() * 50, width: 1.5 + r() * 2, depth: 2 + r() * 3 });
  }
  mud.push({ x: -4, z: -1, width: 3.5, depth: 2.2 }); // a poça de sempre na praça

  // Carros: avenida (dois sentidos) e estrada de terra (dois sentidos)
  const OUT = 8; // entram e saem fora do mapa
  const lanes: Lane[] = [
    { id: "av-east", from: { x: BOUNDS.minX - OUT, z: AVENUE.z - 2 }, to: { x: BOUNDS.maxX + OUT, z: AVENUE.z - 2 }, speed: 10, gapS: [3, 7] },
    { id: "av-west", from: { x: BOUNDS.maxX + OUT, z: AVENUE.z + 2 }, to: { x: BOUNDS.minX - OUT, z: AVENUE.z + 2 }, speed: 9, gapS: [3, 8] },
    { id: "road-north", from: { x: DIRT_ROAD.x + 1.6, z: BOUNDS.maxZ + OUT }, to: { x: DIRT_ROAD.x + 1.6, z: BOUNDS.minZ - OUT }, speed: 6, gapS: [6, 14] },
    { id: "road-south", from: { x: DIRT_ROAD.x - 1.6, z: BOUNDS.minZ - OUT }, to: { x: DIRT_ROAD.x - 1.6, z: BOUNDS.maxZ + OUT }, speed: 6, gapS: [6, 14] },
  ];

  // Grafo dos figurantes: cruzamentos das ruas de terra (sem a estrada nem a avenida) + o centro da praça
  const gx = Z_STREETS.filter((s) => s.surface === "dirt").map((s) => s.x);
  const gz = X_STREETS.filter((s) => s.surface === "dirt").map((s) => s.z);
  const nodes: Point[] = [];
  const idx = (i: number, j: number) => j * gx.length + i;
  for (const z of gz) for (const x of gx) nodes.push({ x, z });
  const edges: Array<[number, number]> = [];
  for (let j = 0; j < gz.length; j++) {
    for (let i = 0; i < gx.length; i++) {
      if (i + 1 < gx.length) edges.push([idx(i, j), idx(i + 1, j)]);
      if (j + 1 < gz.length) edges.push([idx(i, j), idx(i, j + 1)]);
    }
  }
  const plazaNode = nodes.push({ x: -6, z: 0 }) - 1;
  for (const c of [idx(1, 1), idx(2, 1), idx(1, 2), idx(2, 2)]) edges.push([plazaNode, c]);

  // Zungueira: entra a oeste pela rua S2, atravessa a praça, desce para S3, sobe a T4 e sai a oeste pela S1
  const zungueiraRoute: Point[] = [
    { x: BOUNDS.minX - 2, z: -9 },
    { x: -18, z: -9 },
    { x: -6, z: 0 },
    { x: 2, z: 10 },
    { x: 17, z: 10 },
    { x: 17, z: -26 },
    { x: BOUNDS.minX - 2, z: -26 },
  ];

  // Pontos de nascimento: praça e ruas de terra, longe dos carros. Vermelhos a oeste, azuis a este (alternados).
  const spawnPoints: Point[] = [
    { x: -14, z: 5 },
    { x: -2, z: 5 },
    { x: -14, z: -5 },
    { x: -2, z: -3 },
    { x: -28, z: -8 },
    { x: 10, z: -8 },
    { x: -28, z: 11 },
    { x: 10, z: 11 },
    { x: -38, z: 0 },
    { x: 17, z: 0 },
    { x: -18, z: -18 },
    { x: 2, z: -18 },
  ];

  const streets: StreetVisual[] = [
    ...X_STREETS.map((s) => ({ x: 0, z: s.z, width: W, depth: s.w, surface: s.surface })),
    ...Z_STREETS.map((s) => {
      const end = AVENUE.z - AVENUE.w / 2;
      return { x: s.x, z: (BOUNDS.minZ + end) / 2, width: s.w, depth: end - BOUNDS.minZ, surface: s.surface };
    }),
  ];

  // Postes de electricidade de madeira ao longo das ruas de terra
  const poles: Point[] = [];
  for (const s of X_STREETS.slice(0, 3)) {
    for (let x = BOUNDS.minX + 5; x < BOUNDS.maxX - 3; x += 13) poles.push({ x, z: s.z - s.w / 2 + 0.25 });
  }

  // Algumas mangueiras nos quintais (só visuais, por cima das casas não ficam bem: usar becos e cantos)
  for (const p of [
    { x: -43, z: -18 },
    { x: 24, z: 2 },
    { x: 40, z: -18 },
    { x: -30, z: 19 },
  ]) {
    trees.push(p);
    obstacles.push({ id: `tree-${n++}`, kind: "tree", x: p.x, z: p.z, width: 1.2, depth: 1.2 });
  }

  // Remove as casas que tapam árvores ou pontos de nascimento
  const clear: Rect[] = [
    ...trees.map((t) => ({ x: t.x, z: t.z, width: 4, depth: 4 })),
    ...spawnPoints.map((s) => ({ x: s.x, z: s.z, width: 2, depth: 2 })),
  ];
  const kept = obstacles.filter((o) => o.kind !== "house" || !clear.some((c) => overlaps(o, c)));

  // Objectos no chão: espalhados pelas zonas (sempre a mesma disposição: semente fixa)
  const weaponSpawns = layoutItems(
    { id: "bairro", bounds: BOUNDS, obstacles: kept, lanes, spawnPoints },
    BAIRRO_ITEM_COUNTS,
    makeRng(0x41524d41), // "ARMA"
  );

  return {
    id: "bairro",
    name: "Bairro",
    bounds: BOUNDS,
    obstacles: kept,
    spawnPoints,
    mud,
    lanes,
    walkGraph: { nodes, edges },
    zungueiraRoute,
    pedestrians: 15, // figurantes (crowd.ts)
    weaponSpawns,
    firearmSpots: { pistola: { ...PARKED_VAN }, ak: { x: PLAZA.x, z: PLAZA.z } },
    streets,
    plaza: PLAZA,
    trees,
    poles,
  };
}

export const BAIRRO_MAP: MapDef = buildBairro();
