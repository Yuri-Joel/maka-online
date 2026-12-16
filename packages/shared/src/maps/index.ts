import { z } from "zod";
import { ITEM_KINDS } from "../combat";
import { PLAYER_RADIUS } from "../constants";
import { BAIRRO_MAP, makeRng } from "./bairro";
import { FILA_MAP } from "./fila";
import { GOLF2_LAYOUT, GOLF2_MAP } from "./golf2";
import { ILHA_LAYOUT, ILHA_MAP } from "./ilha";
import { CAZENGA_MAP, MALUECA_MAP, TALATONA_MAP, VIANA_MAP } from "./luanda";
import { MAP_IDS, TEST_ARENA_ID, type Lane, type MapDef, type MapId, type Point, type Rect } from "./types";

export * from "./types";
export type { IlhaLayout, RoofFadeZone } from "./ilha";
export type { Golf2Layout, Pitch } from "./golf2";
export {
  BAIRRO_MAP,
  FILA_MAP,
  ILHA_MAP,
  GOLF2_MAP,
  VIANA_MAP,
  TALATONA_MAP,
  MALUECA_MAP,
  CAZENGA_MAP,
  ILHA_LAYOUT,
  GOLF2_LAYOUT,
  makeRng,
};

/** Pontos dos objectos no bairro (o cliente mostra-os antes de chegar o estado). */
export const BAIRRO_WEAPON_SPAWNS = BAIRRO_MAP.weaponSpawns ?? [];

export const MAPS: Record<MapId, MapDef> = {
  bairro: BAIRRO_MAP,
  ilha: ILHA_MAP,
  golf2: GOLF2_MAP,
  viana: VIANA_MAP,
  talatona: TALATONA_MAP,
  malueca: MALUECA_MAP,
  cazenga: CAZENGA_MAP,
};
export const DEFAULT_MAP_ID: MapId = "bairro";

/** Registo: id, nome para o jogador e o desenho (layout) de cada mapa. */
export interface MapEntry {
  id: MapId;
  name: string;
  layout: MapDef;
}
export const MAP_REGISTRY: readonly MapEntry[] = MAP_IDS.map((id) => ({ id, name: MAPS[id].name, layout: MAPS[id] }));

/** Mapas da entrada rápida (um ao acaso). */
export const QUICK_PLAY_MAPS: readonly MapId[] = ["bairro", "ilha", "golf2", "viana", "talatona", "malueca", "cazenga"];
export function randomMapId(rand: () => number = Math.random): MapId {
  return QUICK_PLAY_MAPS[Math.floor(rand() * QUICK_PLAY_MAPS.length)] ?? DEFAULT_MAP_ID;
}

/** Lama: anda a 75% da velocidade. */
export const MUD_SPEED_FACTOR = 0.75;

function inRect(r: Rect, x: number, z: number): boolean {
  return Math.abs(x - r.x) * 2 <= r.width && Math.abs(z - r.z) * 2 <= r.depth;
}

/**
 * Factor de velocidade do terreno nesse ponto (1 = normal). Igual no servidor e na previsão do cliente.
 * Lama 75%; zonas lentas do mapa (água rasa 60%, valas 70%), menos nas passagens (`slowExceptions`).
 */
export function terrainSpeedFactor(map: MapDef, x: number, z: number): number {
  let f = map.mud.some((m) => inRect(m, x, z)) ? MUD_SPEED_FACTOR : 1;
  if (map.slowZones?.length && !map.slowExceptions?.some((r) => inRect(r, x, z))) {
    for (const s of map.slowZones) if (inRect(s, x, z)) f = Math.min(f, s.factor);
  }
  return f;
}

// ── validação (no arranque do servidor e nos testes) ─────────────────────

const PointSchema = z.object({ x: z.number(), z: z.number() });
const RectSchema = z.object({ x: z.number(), z: z.number(), width: z.number().positive(), depth: z.number().positive() });

export const MapDefSchema = z.object({
  id: z.enum([...MAP_IDS, TEST_ARENA_ID]),
  name: z.string().min(1),
  bounds: z.object({ minX: z.number(), maxX: z.number(), minZ: z.number(), maxZ: z.number() }),
  obstacles: z.array(RectSchema.extend({ id: z.string(), kind: z.string() })),
  spawnPoints: z.array(PointSchema).min(1),
  mud: z.array(RectSchema),
  lanes: z.array(
    z.object({ id: z.string(), from: PointSchema, to: PointSchema, speed: z.number().positive(), gapS: z.tuple([z.number(), z.number()]) }),
  ),
  walkGraph: z.object({ nodes: z.array(PointSchema), edges: z.array(z.tuple([z.int().min(0), z.int().min(0)])) }),
  zungueiraRoute: z.array(PointSchema),
  pedestrians: z.int().min(0),
  streets: z.array(RectSchema.extend({ surface: z.enum(["dirt", "asphalt", "dirt_road"]) })),
  trees: z.array(PointSchema),
  poles: z.array(PointSchema),
  weaponSpawns: z.array(PointSchema.extend({ id: z.string(), kind: z.enum(ITEM_KINDS) })).optional(),
  firearmSpots: z.object({ pistola: PointSchema, ak: PointSchema }).optional(),
  slowZones: z.array(RectSchema.extend({ id: z.string(), factor: z.number().gt(0).max(1) })).optional(),
  slowExceptions: z.array(RectSchema).optional(),
  spawnZones: z.object({ red: z.array(PointSchema).min(1), blue: z.array(PointSchema).min(1), ffa: z.array(PointSchema).min(1) }).optional(),
  hideSpots: z.array(PointSchema.extend({ id: z.string(), label: z.string() })).optional(),
  policeEntry: z.array(PointSchema).optional(),
  ball: z.object({ start: PointSchema, home: RectSchema }).optional(),
});

/** Distância mínima entre um ponto de nascimento/objecto e uma faixa de carros (meia largura do carro + folga). */
export const LANE_CLEARANCE = 2;

function distToLane(p: Point, l: Lane): number {
  const dx = l.to.x - l.from.x;
  const dz = l.to.z - l.from.z;
  const l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p.x - l.from.x) * dx + (p.z - l.from.z) * dz) / l2));
  return Math.hypot(p.x - (l.from.x + t * dx), p.z - (l.from.z + t * dz));
}

/**
 * Problemas de um mapa (vazio = bom): a forma (zod) e as regras do desenho — nascimentos, objectos e
 * esconderijos dentro dos limites, fora dos colisores (com o raio do jogador) e longe das faixas dos carros;
 * nascimentos e objectos fora da água; arestas do grafo dos figurantes sem atravessar paredes.
 */
export function mapProblems(map: MapDef): string[] {
  const parsed = MapDefSchema.safeParse(map);
  if (!parsed.success) return [z.prettifyError(parsed.error)];
  const out: string[] = [];
  const b = map.bounds;
  const blocked = (p: Point, pad: number) =>
    map.obstacles.find((o) => Math.abs(p.x - o.x) < o.width / 2 + pad && Math.abs(p.z - o.z) < o.depth / 2 + pad);
  const check = (label: string, p: Point, opts: { road?: boolean; water?: boolean; edge?: boolean } = {}) => {
    if (!opts.edge && (p.x < b.minX + PLAYER_RADIUS || p.x > b.maxX - PLAYER_RADIUS || p.z < b.minZ + PLAYER_RADIUS || p.z > b.maxZ - PLAYER_RADIUS)) {
      out.push(`${label} (${p.x}, ${p.z}) fora dos limites`);
    }
    const o = blocked(p, PLAYER_RADIUS);
    if (o) out.push(`${label} (${p.x}, ${p.z}) dentro de ${o.id}`);
    if (!opts.road && map.lanes.some((l) => distToLane(p, l) < LANE_CLEARANCE)) out.push(`${label} (${p.x}, ${p.z}) na estrada`);
    // água: as zonas lentas com id "agua…"
    if (!opts.water && map.slowZones?.some((s) => s.id.startsWith("agua") && inRect(s, p.x, p.z))) out.push(`${label} (${p.x}, ${p.z}) na água`);
  };
  const z0 = map.spawnZones;
  if (z0) for (const k of ["red", "blue", "ffa"] as const) z0[k].forEach((p, i) => check(`nascimento ${k}${i}`, p));
  for (const w of map.weaponSpawns ?? []) check(`objecto ${w.id}`, w);
  for (const h of map.hideSpots ?? []) check(`esconderijo ${h.id}`, h, { water: true });
  map.walkGraph.nodes.forEach((p, i) => check(`nó ${i}`, p, { road: true, water: true }));
  // a zungueira entra e sai pela borda: as pontas do caminho podem estar fora do mapa
  const last = map.zungueiraRoute.length - 1;
  map.zungueiraRoute.forEach((p, i) => check(`zungueira ${i}`, p, { road: true, water: true, edge: i === 0 || i === last }));
  for (const [a, c] of map.walkGraph.edges) {
    const A = map.walkGraph.nodes[a];
    const B = map.walkGraph.nodes[c];
    if (!A || !B) {
      out.push(`aresta ${a}-${c} sem nó`);
      continue;
    }
    for (let t = 0; t <= 1; t += 0.02) {
      const o = blocked({ x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t }, 0.3);
      if (o) {
        out.push(`aresta ${a}-${c} atravessa ${o.id}`);
        break;
      }
    }
  }
  return out;
}

/** Valida todos os mapas (o game-server chama isto ao arrancar): lança um erro com a lista de problemas. */
export function assertMapsValid(maps: readonly MapDef[] = Object.values(MAPS)): void {
  const problems = maps.flatMap((m) => mapProblems(m).map((p) => `${m.id}: ${p}`));
  if (problems.length) throw new Error(`Mapas inválidos:\n${problems.join("\n")}`);
}
