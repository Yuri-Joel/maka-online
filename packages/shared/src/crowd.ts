/**
 * Figurantes e a confusão aos 100% de MAKA. Os figurantes são lutadores do servidor (Player com `npc = true`):
 * usam o mesmo motor de golpes, arremessos e quedas, e são neutros para todos (também entre eles).
 * - Antes dos 100%: andam pelas ruas; juntam-se de longe à volta das lutas (espectadores); quem lhes bate faz
 *   com que fujam e sobe o MAKA (+NPC_HIT_HEAT).
 * - Aos 100% cada um escolhe um papel (pickRole): brigão, fujão ou atirador de longe. Há um limite de lutadores
 *   (MAX_FIGHTING_NPCS, ou MAX_FIGHTING_NPCS_LOW com gráficos baixos); os outros fogem.
 * - KO: ficam no chão com estrelas NPC_GETUP_MS e levantam-se a fugir. KO de figurante: XP_NPC_KO e +NPC_KO_HEAT.
 * - A polícia também prende os brigões. Quando o MAKA desce abaixo de CROWD_CALM_HEAT, acalmam.
 * - A zungueira nunca luta: pega na bacia e foge.
 */
export const NPC_HP = 40;
export const NPC_GETUP_MS = 15_000;
export const NPC_HIT_HEAT = 2;
export const NPC_KO_HEAT = 4;
export const XP_NPC_KO = 2;
export const NPC_AI_HZ = 10;
/** quantos figurantes no bairro */
export const CROWD_SIZE = 15;
export const MAX_FIGHTING_NPCS = 15;
export const MAX_FIGHTING_NPCS_LOW = 8;
/** os brigões atacam quem estiver até aqui (m) */
export const NPC_FIGHT_RANGE = 10;
/** os atiradores ficam a esta distância do alvo (m) */
export const NPC_THROW_DIST: readonly [number, number] = [6, 10];
/** erro de pontaria dos figurantes ao atirar, por cima da ajuda (± graus) */
export const NPC_THROW_ERROR_DEG = 12;
/** espectadores: ficam a esta distância de uma luta (m), e só vão ver lutas até SPECTATE_RANGE */
export const SPECTATOR_RING: readonly [number, number] = [5, 8];
export const SPECTATE_RANGE = 16;
/** fogem durante isto depois de levarem um golpe (antes dos 100%) */
export const NPC_FLEE_MS = 10_000;
/** abaixo disto (e sem polícia) a confusão acaba */
export const CROWD_CALM_HEAT = 40;
/** figurante preso: sai do mapa e entra outro passado isto */
export const NPC_REPLACE_MS = 20_000;

export const NPC_ROLES = ["calm", "brawler", "runner", "thrower"] as const;
export type NpcRole = (typeof NPC_ROLES)[number];

/** Probabilidades dos papéis aos 100%. */
export const ROLE_WEIGHTS = { brawler: 0.45, runner: 0.35, thrower: 0.2 } as const;

export function pickRole(r: number): Exclude<NpcRole, "calm"> {
  if (r < ROLE_WEIGHTS.brawler) return "brawler";
  if (r < ROLE_WEIGHTS.brawler + ROLE_WEIGHTS.runner) return "runner";
  return "thrower";
}

/**
 * Papéis para todos ao chegar aos 100%: sorteados, mas no máximo `maxFighting` lutadores (brigões + atiradores);
 * os que passam do limite fogem.
 */
export function assignRoles(count: number, maxFighting: number, rand: () => number): Exclude<NpcRole, "calm">[] {
  let fighting = 0;
  const out: Exclude<NpcRole, "calm">[] = [];
  for (let i = 0; i < count; i++) {
    let role = pickRole(rand());
    if (role !== "runner") {
      if (fighting >= maxFighting) role = "runner";
      else fighting++;
    }
    out.push(role);
  }
  return out;
}

/** Ainda é um lutador "a sério" (conta para equipas, placar, polícia, nascer…)? */
export function isFighter(p: { police?: boolean; npc?: boolean }): boolean {
  return !p.police && !p.npc;
}
