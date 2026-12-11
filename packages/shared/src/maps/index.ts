import { BAIRRO_MAP, makeRng } from "./bairro";
import { FILA_MAP } from "./fila";
import type { MapDef, MapId, Rect } from "./types";

export * from "./types";
export { BAIRRO_MAP, FILA_MAP, makeRng };

export const MAPS: Record<MapId, MapDef> = { bairro: BAIRRO_MAP, fila: FILA_MAP };
export const DEFAULT_MAP_ID: MapId = "bairro";

/** Lama: anda a 75% da velocidade. */
export const MUD_SPEED_FACTOR = 0.75;

function inRect(r: Rect, x: number, z: number): boolean {
  return Math.abs(x - r.x) * 2 <= r.width && Math.abs(z - r.z) * 2 <= r.depth;
}

/** Factor de velocidade do terreno nesse ponto (1 = normal). Igual no servidor e na previsão do cliente. */
export function terrainSpeedFactor(map: MapDef, x: number, z: number): number {
  return map.mud.some((m) => inRect(m, x, z)) ? MUD_SPEED_FACTOR : 1;
}
