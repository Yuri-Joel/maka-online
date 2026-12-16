/**
 * Armas de fogo em TODAS as partidas: a "38" (revólver, id interno "pistola") e a AK.
 * Aparecem em vagas (FIREARM_WAVES_MS, contadas desde o início da partida): em cada vaga, uma 38 e uma AK em sítios
 * ao acaso do mapa (firearmSpot), longe dos jogadores e longe uma da outra. Pelo menos 2 armas por partida.
 * Depois de apanhadas não voltam (as balas acabam; vazias só servem para atirar).
 * A polícia nunca usa armas de fogo.
 */
import { itemRespawnSpot } from "./itemSpawns";
import type { SpawnMapLike } from "./spawn";
import type { ItemKind } from "./combat";
import type { Point } from "./maps/types";

/** Instantes (ms desde o início da partida) em que aparece um par de armas (38 + AK). */
export const FIREARM_WAVES_MS: readonly number[] = [20_000, 150_000];
/** Distância mínima entre as duas armas da mesma vaga (m). */
export const FIREARM_MIN_GAP = 15;
export const FIREARMS_NOTICE = "Há armas de fogo neste mapa: aparecem daqui a pouco, fica atento!";
export const FIREARMS_SPAWNED_NOTICE = "Apareceram armas: uma 38 e uma AK! Procura o brilho no mapa.";
/** Tipos que aparecem em cada vaga. */
export const FIREARM_WAVE_KINDS: readonly ItemKind[] = ["pistola", "ak"];
/** id do objecto no chão: fa-<tipo>-<vaga> */
export function firearmDropId(kind: ItemKind, wave: number): string {
  return `fa-${kind}-${wave}`;
}
export function isFirearmDropId(id: string): boolean {
  return id.startsWith("fa-");
}

/** Quantas vagas já deviam ter aparecido ao fim de `elapsedMs` de partida. */
export function firearmWavesDue(elapsedMs: number, waves: readonly number[] = FIREARM_WAVES_MS): number {
  let n = 0;
  for (const t of waves) if (elapsedMs >= t) n++;
  return n;
}

/**
 * Sítios ao acaso para uma vaga: um por tipo, fora das paredes, da estrada e da água (as regras dos objectos do mapa),
 * longe dos jogadores e a ≥ FIREARM_MIN_GAP uns dos outros. Sem sítio que sirva, usa os sítios fixos do mapa.
 */
export function firearmSpots(
  map: SpawnMapLike & { firearmSpots?: { pistola: Point; ak: Point } },
  kinds: readonly ItemKind[],
  items: readonly { kind: ItemKind; x: number; z: number }[],
  players: readonly Point[],
  rand: () => number = Math.random,
): Array<{ kind: ItemKind; x: number; z: number }> {
  const out: Array<{ kind: ItemKind; x: number; z: number }> = [];
  for (const kind of kinds) {
    const placed = [...items, ...out];
    let best: Point | null = null;
    for (let i = 0; i < 12 && !best; i++) {
      const p = itemRespawnSpot(map, kind, placed, players, rand);
      if (p && out.every((o) => Math.hypot(o.x - p.x, o.z - p.z) >= FIREARM_MIN_GAP)) best = p;
    }
    best ??= itemRespawnSpot(map, kind, placed, players, rand);
    const fixed = map.firearmSpots?.[kind === "ak" ? "ak" : "pistola"];
    const spot = best ?? fixed;
    if (spot) out.push({ kind, x: spot.x, z: spot.z });
  }
  return out;
}
