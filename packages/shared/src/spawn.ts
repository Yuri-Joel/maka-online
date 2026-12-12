/**
 * Onde nascem (e renascem) os lutadores. Regras puras, usadas pelo servidor e testadas:
 * - nunca na estrada (perto das faixas dos carros) nem dentro de paredes;
 * - nenhum inimigo a menos de SPAWN_SAFE_DIST com linha de vista;
 * - equipas e esquadrões: cada lado na sua metade (vermelhos a oeste, azuis a este);
 * - todos contra todos: o sítio mais longe de toda a gente (cantos e zonas diferentes).
 */
import { PLAYER_RADIUS, type Bounds, type Obstacle } from "./constants";
import { lineBlocked } from "./aim";
import type { Lane, MapDef, Point } from "./maps/types";
import type { Team } from "./constants";

/** Nenhum inimigo à vista mais perto do que isto (m). */
export const SPAWN_SAFE_DIST = 10;
/** Distância mínima às faixas dos carros (m). */
export const SPAWN_ROAD_CLEARANCE = 4;
/** Espaço entre pontos candidatos (m). */
export const SPAWN_GRID_STEP = 2.5;
/** Distância às bordas do mapa (m). */
const EDGE = 1.5;
/** Folga às paredes (m). */
const WALL_PAD = PLAYER_RADIUS + 0.3;

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
}

export function onRoad(p: Point, lanes: readonly Lane[], clearance = SPAWN_ROAD_CLEARANCE): boolean {
  return lanes.some((l) => distToSegment(p, l.from, l.to) < clearance);
}

export function insideObstacle(p: Point, obstacles: readonly Obstacle[], pad = WALL_PAD): boolean {
  return obstacles.some((o) => Math.abs(p.x - o.x) < o.width / 2 + pad && Math.abs(p.z - o.z) < o.depth / 2 + pad);
}

function inBounds(p: Point, b: Bounds): boolean {
  return p.x >= b.minX + EDGE && p.x <= b.maxX - EDGE && p.z >= b.minZ + EDGE && p.z <= b.maxZ - EDGE;
}

/** O que a grelha precisa de um mapa (também serve um mapa ainda a ser construído). */
export type SpawnMapLike = Pick<MapDef, "id" | "bounds" | "obstacles" | "lanes" | "spawnPoints">;

const gridCache = new Map<string, Point[]>();

/** Todos os pontos livres do mapa (grelha), sem estrada nem paredes. Guardados por mapa. */
export function spawnGrid(map: SpawnMapLike): Point[] {
  const hit = gridCache.get(map.id);
  if (hit) return hit;
  const pts: Point[] = [];
  const b = map.bounds;
  for (let x = b.minX + EDGE; x <= b.maxX - EDGE; x += SPAWN_GRID_STEP) {
    for (let z = b.minZ + EDGE; z <= b.maxZ - EDGE; z += SPAWN_GRID_STEP) {
      const p = { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 };
      if (inBounds(p, b) && !insideObstacle(p, map.obstacles) && !onRoad(p, map.lanes)) pts.push(p);
    }
  }
  // os pontos de nascimento do mapa também contam (se forem válidos)
  for (const sp of map.spawnPoints) {
    if (!insideObstacle(sp, map.obstacles) && !onRoad(sp, map.lanes)) pts.push({ x: sp.x, z: sp.z });
  }
  gridCache.set(map.id, pts);
  return pts;
}

/** Lado de cada equipa: vermelhos a oeste (x < meio), azuis a este. */
export function teamSide(team: Team, map: MapDef, p: Point): boolean {
  const mid = (map.bounds.minX + map.bounds.maxX) / 2;
  return team === "red" ? p.x < mid - 2 : p.x > mid + 2;
}

export interface SpawnOther extends Point {
  /** inimigo de quem vai nascer? */
  enemy: boolean;
}

export interface SpawnRequest {
  map: MapDef;
  /** "side": a metade da equipa; "spread": o mais longe de todos (todos contra todos) */
  layout: "side" | "spread";
  team: Team;
  others: readonly SpawnOther[];
  rand?: () => number;
}

/**
 * Escolhe onde nascer. Pontos proibidos: estrada, paredes, colado a alguém (< 1,6 m), inimigo à vista a < 10 m.
 * "side": na metade certa, de preferência longe dos inimigos (com um pouco de sorte para variar).
 * "spread": o que fica mais longe de toda a gente.
 * Se nada servir, relaxa a regra da vista e depois a metade.
 */
export function chooseSpawn(req: SpawnRequest): Point {
  const { map, layout, team, others } = req;
  const rand = req.rand ?? Math.random;
  // zonas de nascimento do mapa (Ilha, Golf 2): primeiro essas; se nenhuma servir, a grelha
  const zones = zonePoints(map, layout, team);
  const grid = zones.length ? zones : spawnGrid(map);
  const enemies = others.filter((o) => o.enemy);

  // pontuação sem a regra da vista (barata); a vista só se verifica nos melhores, por ordem
  const score = (p: Point): number | null => {
    let minAll = Infinity;
    let minEnemy = Infinity;
    for (const o of others) {
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (d < 1.6) return null;
      if (d < minAll) minAll = d;
      if (o.enemy && d < minEnemy) minEnemy = d;
    }
    // todos contra todos: longe de todos (sem ninguém, cantos diferentes ao acaso); equipas: longe dos inimigos
    return layout === "spread" ? Math.min(minAll, 60) + rand() * 3 : Math.min(minEnemy, 25) + rand() * 8;
  };
  const safe = (p: Point): boolean => {
    for (const e of enemies) {
      if (Math.hypot(e.x - p.x, e.z - p.z) < SPAWN_SAFE_DIST && !lineBlocked(p.x, p.z, e.x, e.z, map.obstacles)) return false;
    }
    return true;
  };

  for (const side of layout === "side" ? [true, false] : [false]) {
    const pts: Point[] = [];
    const scores: number[] = [];
    for (const p of grid) {
      if (side && !teamSide(team, map, p)) continue;
      const s = score(p);
      if (s !== null) {
        pts.push(p);
        scores.push(s);
      }
    }
    if (!pts.length) continue;
    // o melhor que não tenha inimigos à vista a menos de 10 m (procura o máximo; se falhar, o seguinte…);
    // se nenhum dos primeiros servir, o melhor de todos
    let first = -1;
    for (let tries = 0; tries < 60; tries++) {
      let bi = -1;
      for (let i = 0; i < scores.length; i++) if (scores[i]! > -Infinity && (bi < 0 || scores[i]! > scores[bi]!)) bi = i;
      if (bi < 0) break;
      if (first < 0) first = bi;
      if (safe(pts[bi]!)) return { ...pts[bi]! };
      scores[bi] = -Infinity;
    }
    // nas zonas, só um ponto seguro serve; senão tenta a grelha do mapa
    if (zones.length) return chooseSpawn({ ...req, map: { ...map, spawnZones: undefined } });
    return { ...pts[first]! };
  }
  if (zones.length) return chooseSpawn({ ...req, map: { ...map, spawnZones: undefined } });
  return { ...(map.spawnPoints[0] ?? { x: 0, z: 0 }) };
}

/** Distância mínima de um ponto de nascimento às faixas dos carros (meia largura do carro + folga). */
const ZONE_LANE_CLEARANCE = 2;

/** Pontos das zonas de nascimento que servem a este pedido (equipa: os dela; todos contra todos: todos). */
function zonePoints(map: MapDef, layout: SpawnRequest["layout"], team: Team): Point[] {
  const z = map.spawnZones;
  if (!z) return [];
  const pts = layout === "side" ? z[team] : [...z.ffa, ...z.red, ...z.blue];
  return pts.filter((p) => !insideObstacle(p, map.obstacles, PLAYER_RADIUS) && !onRoad(p, map.lanes, ZONE_LANE_CLEARANCE));
}
