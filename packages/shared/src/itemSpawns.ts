/**
 * Onde aparecem os objectos no chão. O mapa é dividido numa grelha de zonas; cada tipo de objecto fica espalhado
 * por zonas diferentes, nunca na estrada nem dentro de paredes, com pelo menos ITEM_SAME_KIND_MIN_DIST entre dois
 * objectos iguais. Quando um é apanhado, volta (WEAPON_RESPAWN_MS depois) num ponto livre ao acaso, longe dos jogadores.
 */
import type { ItemKind } from "./combat";
import type { MapDef, Point, WeaponSpawn } from "./maps/types";
import { spawnGrid, type SpawnMapLike } from "./spawn";

/** Distância mínima entre dois objectos do mesmo tipo (m). */
export const ITEM_SAME_KIND_MIN_DIST = 8;
/** Distância mínima entre dois objectos quaisquer (m). */
export const ITEM_ANY_MIN_DIST = 2.5;
/** Um objecto que volta aparece a mais do que isto de qualquer jogador (m). */
export const ITEM_RESPAWN_PLAYER_DIST = 6;
/** Zonas: colunas × linhas. */
export const ITEM_ZONE_COLS = 4;
export const ITEM_ZONE_ROWS = 3;

/** Quantos de cada no bairro. */
export const BAIRRO_ITEM_COUNTS: Record<ItemKind, number> = {
  pedra: 6,
  garrafa: 4,
  faca: 2,
  catana: 2,
  pau: 3,
  tabua: 2,
  bidao: 2,
  // as armas de fogo não estão no chão: só aparecem nas partidas especiais (firearms.ts)
  pistola: 0,
  ak: 0,
  remo: 0,
  bloco: 0,
};

export function zoneOf(map: Pick<MapDef, "bounds">, p: Point): number {
  const b = map.bounds;
  const cx = Math.min(ITEM_ZONE_COLS - 1, Math.max(0, Math.floor(((p.x - b.minX) / (b.maxX - b.minX)) * ITEM_ZONE_COLS)));
  const cz = Math.min(ITEM_ZONE_ROWS - 1, Math.max(0, Math.floor(((p.z - b.minZ) / (b.maxZ - b.minZ)) * ITEM_ZONE_ROWS)));
  return cz * ITEM_ZONE_COLS + cx;
}

interface Placed extends Point {
  kind: ItemKind;
}

function fits(p: Point, kind: ItemKind, items: readonly Placed[]): boolean {
  for (const it of items) {
    const d = Math.hypot(it.x - p.x, it.z - p.z);
    if (d < ITEM_ANY_MIN_DIST) return false;
    if (it.kind === kind && d < ITEM_SAME_KIND_MIN_DIST) return false;
  }
  return true;
}

/** Zonas por ordem de preferência para mais um `kind`: as que têm menos desse tipo, depois menos objectos. */
function zoneOrder(map: SpawnMapLike, kind: ItemKind, items: readonly Placed[], rand: () => number): number[] {
  const n = ITEM_ZONE_COLS * ITEM_ZONE_ROWS;
  const same = new Array<number>(n).fill(0);
  const all = new Array<number>(n).fill(0);
  for (const it of items) {
    const z = zoneOf(map, it);
    all[z]!++;
    if (it.kind === kind) same[z]!++;
  }
  const jitter = Array.from({ length: n }, () => rand());
  return Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => same[a]! - same[b]! || all[a]! - all[b]! || jitter[a]! - jitter[b]!,
  );
}

function pickIn(
  map: SpawnMapLike,
  zones: number[],
  ok: (p: Point) => boolean,
  rand: () => number,
): Point | null {
  const grid = spawnGrid(map);
  for (const z of zones) {
    const cand = grid.filter((p) => zoneOf(map, p) === z && ok(p));
    if (cand.length) return { ...cand[Math.floor(rand() * cand.length)]! };
  }
  return null;
}

/** Disposição inicial (com uma semente fixa, é sempre a mesma no mesmo mapa). */
export function layoutItems(map: SpawnMapLike, counts: Partial<Record<ItemKind, number>>, rand: () => number): WeaponSpawn[] {
  const out: (WeaponSpawn & Placed)[] = [];
  const kinds = (Object.keys(counts) as ItemKind[]).sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
  // um de cada vez, em rodízio, para nenhum tipo ficar com as melhores zonas
  const left = { ...counts };
  let placedAny = true;
  while (placedAny) {
    placedAny = false;
    for (const kind of kinds) {
      if (!left[kind]) continue;
      left[kind]!--;
      const p = pickIn(map, zoneOrder(map, kind, out, rand), (q) => fits(q, kind, out), rand);
      if (!p) continue;
      const n = out.filter((o) => o.kind === kind).length + 1;
      out.push({ id: `wp-${kind}-${n}`, kind, x: p.x, z: p.z });
      placedAny = true;
    }
    if (Object.values(left).some((v) => (v ?? 0) > 0)) placedAny = true;
    else break;
  }
  return out;
}

/**
 * Onde volta a aparecer um objecto apanhado: um ponto livre ao acaso, a mais de ITEM_RESPAWN_PLAYER_DIST de qualquer
 * jogador, nas zonas com menos objectos desse tipo, longe dos iguais. null se não houver (tenta-se mais tarde).
 */
export function itemRespawnSpot(
  map: SpawnMapLike,
  kind: ItemKind,
  items: readonly Placed[],
  players: readonly Point[],
  rand: () => number = Math.random,
): Point | null {
  const farFromPlayers = (p: Point) => players.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > ITEM_RESPAWN_PLAYER_DIST);
  return pickIn(map, zoneOrder(map, kind, items, rand), (p) => farFromPlayers(p) && fits(p, kind, items), rand);
}
