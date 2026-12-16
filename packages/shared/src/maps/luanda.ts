import type { Obstacle } from "../constants";
import { BAIRRO_ITEM_COUNTS, layoutItems } from "../itemSpawns";
import { makeRng } from "./bairro";
import type { HideSpot, Lane, MapDef, Point, Rect, StreetVisual } from "./types";

const W = 96;
const D = 72;
const BOUNDS = { minX: -W / 2, maxX: W / 2, minZ: -D / 2, maxZ: D / 2 } as const;

interface GridStreet {
  c: number;
  w: number;
  surface: "dirt" | "asphalt" | "dirt_road";
  carRoad?: boolean;
}

interface LuandaGridSpec {
  id: "viana" | "talatona" | "malueca" | "cazenga";
  name: string;
  seed: number;
  xStreets: readonly GridStreet[];
  zStreets: readonly GridStreet[];
  plaza: Rect;
  plazaNode: Point;
  plazaTree: Point;
  stalls: readonly { x: number; z: number; color: number; seed: number }[];
  parkedVans: readonly Point[];
  extraTrees: readonly Point[];
  hideSpots: readonly HideSpot[];
  spawnPoints: readonly Point[];
  zungueiraRoute: readonly Point[];
  pedestrians: number;
  avSpeed: [number, number];
  roadSpeed: number;
  /** Becos horizontais entre duas filas no mesmo quarteirão */
  becoZChance: number;
  becoZWidth: number;
  /** Becos verticais entre casas vizinhas */
  becoXChance: number;
  becoXWidth: number;
  /** Largura das casas [min, span] */
  houseW: [number, number];
  /** Probabilidade de edifício de 2 andares e altura base */
  twoFloorChance: number;
  slabChance: number;
  houseHeight: [number, number];
  /** Poças de lama (0 para asfalto limpo como Talatona) */
  mudCountPerX: number;
  mudInZ: boolean;
  mudExtra?: Rect;
}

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

function buildLuandaMap(spec: LuandaGridSpec): MapDef {
  const r = makeRng(spec.seed);
  const obstacles: Obstacle[] = [];
  let n = 0;

  const avenue = spec.xStreets.find((s) => s.carRoad) ?? spec.xStreets[spec.xStreets.length - 1]!;
  const dirtRoad = spec.zStreets.find((s) => s.carRoad) ?? spec.zStreets[spec.zStreets.length - 1]!;

  const xs = gaps(BOUNDS.minX, BOUNDS.maxX, spec.zStreets.map((s) => ({ c: s.c, w: s.w })));
  const zs = gaps(BOUNDS.minZ, BOUNDS.maxZ, spec.xStreets.map((s) => ({ c: s.c, w: s.w })));
  const SETBACK = 0.5;

  for (const [x0, x1] of xs) {
    for (const [z0, z1] of zs) {
      const block: Rect = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, width: x1 - x0, depth: z1 - z0 };
      if (overlaps(block, spec.plaza)) continue;

      // a sul da avenida: só quiosques no passeio
      if (z0 >= avenue.c) {
        for (let x = x0 + 4; x < x1 - 4; x += 9 + r() * 8) {
          if (r() < 0.55) {
            obstacles.push({
              id: `${spec.id}-kiosk-${n++}`,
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
      const rows: Array<[number, number, "n" | "s"]> = [];
      if (bz1 - bz0 >= 7.0) {
        const mid = (bz0 + bz1) / 2;
        const gap = r() < spec.becoZChance ? spec.becoZWidth / 2 : 0;
        rows.push([bz0, mid - gap, "n"], [mid + gap, bz1, "s"]);
      } else {
        rows.push([bz0, bz1, (z0 + z1) / 2 > 18 ? "s" : "n"]);
      }

      for (const [rz0, rz1, front] of rows) {
        let x = bx0;
        while (x < bx1 - 2.3) {
          let w = spec.houseW[0] + r() * spec.houseW[1];
          if (bx1 - (x + w) < 2.6) w = bx1 - x;
          const shallow = r() < 0.28 ? Math.min(2.2, (rz1 - rz0) * 0.28) : 0;
          const hz0 = front === "n" ? rz0 + shallow : rz0;
          const hz1 = front === "s" ? rz1 - shallow : rz1;
          const twoFloors = r() < spec.twoFloorChance;
          obstacles.push({
            id: `${spec.id}-house-${n++}`,
            kind: "house",
            x: x + w / 2,
            z: (hz0 + hz1) / 2,
            width: w,
            depth: hz1 - hz0,
            look: {
              height: twoFloors ? 5.6 + r() * 0.8 : spec.houseHeight[0] + r() * spec.houseHeight[1],
              color: Math.floor(r() * 12),
              roof: twoFloors || r() < spec.slabChance ? "slab" : "zinc",
              front,
              seed: r(),
            },
          });
          x += w;
          if (r() < spec.becoXChance) x += spec.becoXWidth;
        }
      }
    }
  }

  const trees: Point[] = [spec.plazaTree];
  obstacles.push({ id: `${spec.id}-plaza-tree`, kind: "tree", x: spec.plazaTree.x, z: spec.plazaTree.z, width: 1.4, depth: 1.4 });
  spec.stalls.forEach((st, idx) => {
    obstacles.push({
      id: `${spec.id}-stall-${idx + 1}`,
      kind: "stall",
      x: st.x,
      z: st.z,
      width: 2.4,
      depth: 1.2,
      look: { color: st.color, seed: st.seed },
    });
  });
  spec.parkedVans.forEach((v, idx) => {
    obstacles.push({
      id: `${spec.id}-van-${idx + 1}`,
      kind: "candongueiro",
      x: v.x,
      z: v.z,
      width: 1.5,
      depth: 2.8,
    });
  });

  const mud: Rect[] = [];
  if (spec.mudCountPerX > 0) {
    for (const s of spec.xStreets.filter((st) => !st.carRoad && st.surface === "dirt")) {
      for (let i = 0; i < spec.mudCountPerX; i++) {
        mud.push({
          x: BOUNDS.minX + 6 + r() * (W - 12),
          z: s.c + (r() - 0.5) * Math.max(1, s.w - 2.5),
          width: 2 + r() * 2.8,
          depth: 1.4 + r() * 1.8,
        });
      }
    }
  }
  if (spec.mudInZ) {
    for (const s of spec.zStreets) {
      mud.push({
        x: s.c + (r() - 0.5) * 1.4,
        z: BOUNDS.minZ + 8 + r() * 48,
        width: 1.5 + r() * 1.8,
        depth: 2 + r() * 2.6,
      });
    }
  }
  if (spec.mudExtra) mud.push(spec.mudExtra);

  const OUT = 8;
  const lanes: Lane[] = [
    { id: `${spec.id}-av-east`, from: { x: BOUNDS.minX - OUT, z: avenue.c - 2 }, to: { x: BOUNDS.maxX + OUT, z: avenue.c - 2 }, speed: spec.avSpeed[0], gapS: [3, 7] },
    { id: `${spec.id}-av-west`, from: { x: BOUNDS.maxX + OUT, z: avenue.c + 2 }, to: { x: BOUNDS.minX - OUT, z: avenue.c + 2 }, speed: spec.avSpeed[1], gapS: [3, 8] },
    { id: `${spec.id}-road-n`, from: { x: dirtRoad.c + 1.6, z: BOUNDS.maxZ + OUT }, to: { x: dirtRoad.c + 1.6, z: BOUNDS.minZ - OUT }, speed: spec.roadSpeed, gapS: [6, 14] },
    { id: `${spec.id}-road-s`, from: { x: dirtRoad.c - 1.6, z: BOUNDS.minZ - OUT }, to: { x: dirtRoad.c - 1.6, z: BOUNDS.maxZ + OUT }, speed: spec.roadSpeed, gapS: [6, 14] },
  ];

  // Grafo nos cruzamentos livres (sem a avenida nem a estrada vertical dos carros)
  const gx = spec.zStreets.filter((s) => !s.carRoad).map((s) => s.c);
  const gz = spec.xStreets.filter((s) => !s.carRoad).map((s) => s.c);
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
  const pNodeIdx = nodes.push(spec.plazaNode) - 1;
  // liga a praça aos 4 cruzamentos mais próximos dela
  const sortedCorners = nodes
    .slice(0, pNodeIdx)
    .map((pt, ni) => ({ ni, d: Math.hypot(pt.x - spec.plazaNode.x, pt.z - spec.plazaNode.z) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 4);
  for (const c of sortedCorners) edges.push([pNodeIdx, c.ni]);

  const streets: StreetVisual[] = [
    ...spec.xStreets.map((s) => ({ x: 0, z: s.c, width: W, depth: s.w, surface: s.surface })),
    ...spec.zStreets.map((s) => {
      const end = avenue.c - avenue.w / 2;
      return { x: s.c, z: (BOUNDS.minZ + end) / 2, width: s.w, depth: end - BOUNDS.minZ, surface: s.surface };
    }),
  ];

  const poles: Point[] = [];
  for (const s of spec.xStreets.filter((st) => !st.carRoad)) {
    for (let x = BOUNDS.minX + 5; x < BOUNDS.maxX - 3; x += 13) poles.push({ x, z: s.c - s.w / 2 + 0.25 });
  }

  for (const p of spec.extraTrees) {
    trees.push(p);
    obstacles.push({ id: `${spec.id}-tree-${n++}`, kind: "tree", x: p.x, z: p.z, width: 1.2, depth: 1.2 });
  }

  const clear: Rect[] = [
    ...trees.map((t) => ({ x: t.x, z: t.z, width: 4, depth: 4 })),
    ...spec.spawnPoints.map((s) => ({ x: s.x, z: s.z, width: 2.2, depth: 2.2 })),
    ...spec.hideSpots.map((h) => ({ x: h.x, z: h.z, width: 2.2, depth: 2.2 })),
  ];
  const kept = obstacles.filter((o) => o.kind !== "house" || !clear.some((c) => overlaps(o, c)));

  const weaponSpawns = layoutItems(
    { id: spec.id, bounds: BOUNDS, obstacles: kept, lanes, spawnPoints: spec.spawnPoints },
    BAIRRO_ITEM_COUNTS,
    makeRng(spec.seed ^ 0x13579),
  );

  return {
    id: spec.id,
    name: spec.name,
    bounds: BOUNDS,
    obstacles: kept,
    spawnPoints: spec.spawnPoints,
    mud,
    lanes,
    walkGraph: { nodes, edges },
    zungueiraRoute: spec.zungueiraRoute,
    pedestrians: spec.pedestrians,
    weaponSpawns,
    firearmSpots: { pistola: { ...spec.parkedVans[0]! }, ak: { x: spec.plaza.x, z: spec.plaza.z } },
    streets,
    plaza: spec.plaza,
    trees,
    poles,
    hideSpots: spec.hideSpots,
  };
}

// ---------------------------------------------------------------------------
// 1. VIANA — Avenida comercial, oficinas, 2 candongueiros na paragem e becos
// ---------------------------------------------------------------------------
export const VIANA_MAP: MapDef = buildLuandaMap({
  id: "viana",
  name: "Viana",
  seed: 0x5649414e,
  xStreets: [
    { c: -26, w: 5.0, surface: "dirt" },
    { c: -9, w: 6.0, surface: "asphalt" },
    { c: 11, w: 5.0, surface: "dirt" },
    { c: 28, w: 9.0, surface: "asphalt", carRoad: true },
  ],
  zStreets: [
    { c: -38, w: 5.0, surface: "dirt" },
    { c: -18, w: 5.2, surface: "dirt" },
    { c: 2, w: 5.2, surface: "dirt" },
    { c: 17, w: 4.4, surface: "dirt" },
    { c: 31, w: 7.0, surface: "dirt_road", carRoad: true },
  ],
  plaza: { x: -8, z: 1.5, width: 15, depth: 14 },
  plazaNode: { x: -6, z: 0 },
  plazaTree: { x: -13, z: -1 },
  stalls: [
    { x: -8, z: 7.4, color: 4, seed: 0.2 },
    { x: -8, z: -4.6, color: 1, seed: 0.6 },
    { x: -13.5, z: 1.5, color: 3, seed: 0.8 },
  ],
  parkedVans: [
    { x: -1.8, z: 1.5 },
    { x: -5.2, z: -4.2 },
  ],
  extraTrees: [
    { x: -43, z: -18 },
    { x: 24, z: 2 },
    { x: 40, z: -18 },
    { x: -30, z: 19 },
  ],
  hideSpots: [
    { id: "viana-hide-1", x: -18, z: 1.5, label: "Paragem de Viana" },
    { id: "viana-hide-2", x: 17, z: -18, label: "Oficina Norte" },
    { id: "viana-hide-3", x: -38, z: -9, label: "Armazém Oeste" },
    { id: "viana-hide-4", x: 10, z: 11, label: "Esquina do Mercado" },
  ],
  spawnPoints: [
    { x: -14, z: 5 }, { x: -3.5, z: 5 }, { x: -14, z: -4.5 }, { x: -3.5, z: -3.5 },
    { x: -28, z: -9 }, { x: 10, z: -9 }, { x: -28, z: 11 }, { x: 10, z: 11 },
    { x: -38, z: 0 }, { x: 17, z: 0 }, { x: -18, z: -18 }, { x: 2, z: -18 },
  ],
  zungueiraRoute: [
    { x: BOUNDS.minX - 2, z: -9 }, { x: -18, z: -9 }, { x: -6, z: 0 },
    { x: 2, z: 11 }, { x: 17, z: 11 }, { x: 17, z: -26 }, { x: BOUNDS.minX - 2, z: -26 },
  ],
  pedestrians: 15,
  avSpeed: [10.5, 9.5],
  roadSpeed: 6.5,
  becoZChance: 0.45,
  becoZWidth: 1.8,
  becoXChance: 0.35,
  becoXWidth: 1.8,
  houseW: [3.8, 3.2],
  twoFloorChance: 0.38,
  slabChance: 0.45,
  houseHeight: [3.0, 1.1],
  mudCountPerX: 2,
  mudInZ: true,
  mudExtra: { x: -4.5, z: -1.5, width: 3.0, depth: 2.0 },
});

// ---------------------------------------------------------------------------
// 2. TALATONA — Ruas todas em asfalto, prédios modernos, praça ampla, zero lama
// ---------------------------------------------------------------------------
export const TALATONA_MAP: MapDef = buildLuandaMap({
  id: "talatona",
  name: "Talatona",
  seed: 0x54414c41,
  xStreets: [
    { c: -27, w: 5.5, surface: "asphalt" },
    { c: -8, w: 6.0, surface: "asphalt" },
    { c: 11, w: 5.8, surface: "asphalt" },
    { c: 28, w: 9.0, surface: "asphalt", carRoad: true },
  ],
  zStreets: [
    { c: -38, w: 5.4, surface: "asphalt" },
    { c: -18, w: 5.6, surface: "asphalt" },
    { c: 2, w: 5.6, surface: "asphalt" },
    { c: 17, w: 5.0, surface: "asphalt" },
    { c: 31, w: 7.0, surface: "asphalt", carRoad: true },
  ],
  plaza: { x: -8, z: 1.5, width: 15, depth: 14 },
  plazaNode: { x: -6, z: 0 },
  plazaTree: { x: -13, z: -1 },
  stalls: [
    { x: -8, z: 7.5, color: 3, seed: 0.4 },
    { x: -8, z: -4.8, color: 0, seed: 0.5 },
  ],
  parkedVans: [{ x: -1.8, z: 1.5 }],
  extraTrees: [
    { x: -43, z: -18 },
    { x: 24, z: 2 },
    { x: 40, z: -18 },
    { x: -30, z: 19 },
  ],
  hideSpots: [
    { id: "tala-hide-1", x: -18, z: 11, label: "Esquina da Torre" },
    { id: "tala-hide-2", x: 17, z: -8, label: "Alameda Leste" },
    { id: "tala-hide-3", x: -38, z: -8, label: "Passeio Oeste" },
    { id: "tala-hide-4", x: 2, z: -18, label: "Condomínio Norte" },
  ],
  spawnPoints: [
    { x: -14, z: 5 }, { x: -3.5, z: 5 }, { x: -14, z: -5 }, { x: -3.5, z: -3.5 },
    { x: -28, z: -8 }, { x: 10, z: -8 }, { x: -28, z: 11 }, { x: 10, z: 11 },
    { x: -38, z: 0 }, { x: 17, z: 0 }, { x: -18, z: -18 }, { x: 2, z: -18 },
  ],
  zungueiraRoute: [
    { x: BOUNDS.minX - 2, z: -8 }, { x: -18, z: -8 }, { x: -6, z: 0 },
    { x: 2, z: 11 }, { x: 17, z: 11 }, { x: 17, z: -27 }, { x: BOUNDS.minX - 2, z: -27 },
  ],
  pedestrians: 13,
  avSpeed: [11.5, 10.5],
  roadSpeed: 7.5,
  becoZChance: 0.25,
  becoZWidth: 2.0,
  becoXChance: 0.25,
  becoXWidth: 2.0,
  houseW: [4.2, 3.2],
  twoFloorChance: 0.72,
  slabChance: 0.82,
  houseHeight: [3.2, 1.0],
  mudCountPerX: 0,
  mudInZ: false,
});

// ---------------------------------------------------------------------------
// 3. MALUECA — Musseque denso de terra batida, zinco, poças de lama e becos
// ---------------------------------------------------------------------------
export const MALUECA_MAP: MapDef = buildLuandaMap({
  id: "malueca",
  name: "Malueca",
  seed: 0x4d414c55,
  xStreets: [
    { c: -27, w: 4.4, surface: "dirt" },
    { c: -8, w: 4.5, surface: "dirt" },
    { c: 11, w: 4.4, surface: "dirt" },
    { c: 28, w: 9.0, surface: "asphalt", carRoad: true },
  ],
  zStreets: [
    { c: -38, w: 4.4, surface: "dirt" },
    { c: -18, w: 4.5, surface: "dirt" },
    { c: 2, w: 4.5, surface: "dirt" },
    { c: 17, w: 4.0, surface: "dirt" },
    { c: 31, w: 7.0, surface: "dirt_road", carRoad: true },
  ],
  plaza: { x: -8, z: 1.5, width: 15, depth: 14 },
  plazaNode: { x: -6, z: 0 },
  plazaTree: { x: -13, z: -1 },
  stalls: [
    { x: -8, z: 7.5, color: 2, seed: 0.25 },
    { x: -8, z: -4.8, color: 6, seed: 0.75 },
  ],
  parkedVans: [{ x: -1.8, z: 1.5 }],
  extraTrees: [
    { x: -43, z: -18 },
    { x: 24, z: 2 },
    { x: 40, z: -18 },
    { x: -30, z: 19 },
  ],
  hideSpots: [
    { id: "mal-hide-1", x: -28, z: -8, label: "Beco da Malueca" },
    { id: "mal-hide-2", x: 10, z: 11, label: "Quintal de Zinco" },
    { id: "mal-hide-3", x: 17, z: -18, label: "Beco Norte" },
    { id: "mal-hide-4", x: -38, z: 11, label: "Esquina da Lama" },
  ],
  spawnPoints: [
    { x: -14, z: 5 }, { x: -3.5, z: 5 }, { x: -14, z: -5 }, { x: -3.5, z: -3.5 },
    { x: -28, z: -8 }, { x: 10, z: -8 }, { x: -28, z: 11 }, { x: 10, z: 11 },
    { x: -38, z: 0 }, { x: 17, z: 0 }, { x: -18, z: -18 }, { x: 2, z: -18 },
  ],
  zungueiraRoute: [
    { x: BOUNDS.minX - 2, z: -8 }, { x: -18, z: -8 }, { x: -6, z: 0 },
    { x: 2, z: 11 }, { x: 17, z: 11 }, { x: 17, z: -27 }, { x: BOUNDS.minX - 2, z: -27 },
  ],
  pedestrians: 17,
  avSpeed: [9.5, 9.0],
  roadSpeed: 6.0,
  becoZChance: 0.6,
  becoZWidth: 1.65,
  becoXChance: 0.5,
  becoXWidth: 1.65,
  houseW: [3.2, 2.4],
  twoFloorChance: 0.08,
  slabChance: 0.12,
  houseHeight: [2.4, 0.8],
  mudCountPerX: 4,
  mudInZ: true,
  mudExtra: { x: -4.2, z: -1.0, width: 3.8, depth: 2.5 },
});

// ---------------------------------------------------------------------------
// 4. CAZENGA — MUITOS BECOS! Labirinto apertado com muitas passagens e atalhos
// ---------------------------------------------------------------------------
export const CAZENGA_MAP: MapDef = buildLuandaMap({
  id: "cazenga",
  name: "Cazenga",
  seed: 0x43415a45,
  xStreets: [
    { c: -28, w: 3.8, surface: "dirt" },
    { c: -14, w: 3.8, surface: "dirt" },
    { c: 0, w: 3.8, surface: "dirt" },
    { c: 14, w: 3.8, surface: "dirt" },
    { c: 28, w: 9.0, surface: "asphalt", carRoad: true },
  ],
  zStreets: [
    { c: -40, w: 3.6, surface: "dirt" },
    { c: -24, w: 3.6, surface: "dirt" },
    { c: -8, w: 3.6, surface: "dirt" },
    { c: 8, w: 3.6, surface: "dirt" },
    { c: 22, w: 3.6, surface: "dirt" },
    { c: 34, w: 6.5, surface: "dirt_road", carRoad: true },
  ],
  plaza: { x: -16, z: -7, width: 12, depth: 10 },
  plazaNode: { x: -15, z: -6 },
  plazaTree: { x: -20.5, z: -5.5 },
  stalls: [
    { x: -16, z: -2.8, color: 5, seed: 0.3 },
    { x: -16, z: -10.6, color: 2, seed: 0.8 },
  ],
  parkedVans: [{ x: -11.5, z: -6.5 }],
  extraTrees: [
    { x: -44, z: -21 },
    { x: 15, z: -21 },
    { x: 42, z: -7 },
    { x: -32, z: 20 },
  ],
  hideSpots: [
    { id: "caz-hide-1", x: -32, z: -7, label: "Beco das Flores" },
    { id: "caz-hide-2", x: 0, z: -7, label: "Beco Central" },
    { id: "caz-hide-3", x: 15, z: 7, label: "Beco da Vala" },
    { id: "caz-hide-4", x: -16, z: 7, label: "Travessa Sul" },
    { id: "caz-hide-5", x: 0, z: -21, label: "Beco Norte" },
  ],
  spawnPoints: [
    { x: -24, z: -14 }, { x: -8, z: -14 }, { x: -24, z: 0 }, { x: -8, z: 0 },
    { x: 8, z: -14 }, { x: 22, z: -14 }, { x: 8, z: 0 }, { x: 22, z: 0 },
    { x: -40, z: 0 }, { x: -40, z: -14 }, { x: 8, z: 14 }, { x: -8, z: 14 },
  ],
  zungueiraRoute: [
    { x: BOUNDS.minX - 2, z: 0 }, { x: -24, z: 0 }, { x: -15, z: -6 },
    { x: -8, z: -14 }, { x: 8, z: -14 }, { x: 8, z: 14 }, { x: BOUNDS.minX - 2, z: 14 },
  ],
  pedestrians: 18,
  avSpeed: [9.5, 9.0],
  roadSpeed: 6.0,
  // Becos muito mais frequentes em todos os quarteirões!
  becoZChance: 0.9,
  becoZWidth: 1.8,
  becoXChance: 0.78,
  becoXWidth: 1.75,
  houseW: [2.6, 1.6],
  twoFloorChance: 0.1,
  slabChance: 0.15,
  houseHeight: [2.5, 0.8],
  mudCountPerX: 3,
  mudInZ: true,
  mudExtra: { x: -13, z: -8.5, width: 2.8, depth: 2.0 },
});
