/**
 * Partida especial com armas de fogo: a cada FIREARMS_MATCH_EVERY partidas na mesma sala.
 * Anuncia-se no início; ao fim de FIREARMS_SPAWN_AFTER_MS aparecem 1 pistola (em cima do candongueiro parado)
 * e 1 AK (no meio da praça), sítios fixos e disputados (MapDef.firearmSpots). Não voltam a aparecer.
 * A polícia nunca usa armas de fogo.
 */
export const FIREARMS_MATCH_EVERY = 5;
export const FIREARMS_SPAWN_AFTER_MS = 60_000;
export const FIREARMS_NOTICE = "Partida especial: há armas de fogo no mapa";
export const FIREARMS_SPAWNED_NOTICE = "Apareceram as armas: pistola no candongueiro, AK na praça!";
/** ids dos objectos no chão (o cliente desenha a pistola por cima do candongueiro) */
export const FIREARM_DROP_IDS = { pistola: "fa-pistola", ak: "fa-ak" } as const;

/** matchNo conta de 1: a 5.ª, a 10.ª… são especiais. */
export function isFirearmsMatch(matchNo: number, every = FIREARMS_MATCH_EVERY): boolean {
  return every > 0 && matchNo > 0 && matchNo % every === 0;
}
