import { ITEMS, type ItemKind } from "./combat";

/**
 * Nível a partir do XP total. O nível n precisa de 100 × (1 + 2 + … + (n−1)) XP:
 * nível 2 aos 100, 3 aos 300, 4 aos 600, 5 aos 1000, 10 aos 4500.
 * Os níveis desbloqueiam primeiro peças de roupa (avatar.ts); o bónus de dano vem no passo do XP.
 */
export const XP_PER_LEVEL_STEP = 100;
export const MAX_LEVEL = 99;

/** XP total para chegar ao nível n. */
export function xpForLevel(n: number): number {
  return (XP_PER_LEVEL_STEP * (n - 1) * n) / 2;
}

export function levelFromXp(xp: number): number {
  if (!(xp > 0)) return 1;
  // inverso de xpForLevel: n = floor((1 + sqrt(1 + 8·xp/100)) / 2)
  const n = Math.floor((1 + Math.sqrt(1 + (8 * xp) / XP_PER_LEVEL_STEP)) / 2);
  return Math.min(MAX_LEVEL, Math.max(1, n));
}

// ── XP ganho nas partidas ───────────────────────────────────────────────────

/** XP por KO à mão (soco, gancho, projecção): é o mais difícil, por isso o que dá mais. */
export const XP_KO_FIST = 30;
/** XP mínimo por KO, mesmo com a arma mais forte. */
export const XP_KO_MIN = 8;
/** Dano de referência: uma arma com este dano dá o mesmo XP que a mão; com o dobro, metade. */
export const XP_KO_REF_DAMAGE = 10;
/** XP por ganhar a partida (a equipa toda, ou o vencedor em todos contra todos). */
export const XP_WIN = 100;
/** XP por empate. */
export const XP_DRAW = 40;
/** XP por jogar a partida até ao fim. */
export const XP_PLAYED = 20;
/** XP por pôr KO um polícia (passo da polícia). */
export const XP_POLICE_KO = 50;

/**
 * XP de um KO, ao contrário do poder da arma: quanto mais forte, menos XP.
 * Sem arma, XP_KO_FIST; com arma, XP_KO_FIST × REF / dano (à mão ou atirada), entre XP_KO_MIN e XP_KO_FIST.
 */
export function koXp(weapon?: ItemKind | "" | null, thrown = false): number {
  if (!weapon) return XP_KO_FIST;
  const spec = ITEMS[weapon];
  // KO a tiro: o mínimo (a arma mais forte de todas)
  if (spec.gun && !thrown) return XP_KO_MIN;
  const damage = thrown ? spec.thrown.damage : (spec.melee?.damage ?? spec.thrown.damage);
  const xp = Math.round((XP_KO_FIST * XP_KO_REF_DAMAGE) / Math.max(1, damage));
  return Math.min(XP_KO_FIST, Math.max(XP_KO_MIN, xp));
}

/** XP de fim de partida: os KOs já somados, mais jogar até ao fim, mais ganhar ou empatar. */
export function matchXp(koXpTotal: number, result: "win" | "draw" | "loss"): number {
  return koXpTotal + XP_PLAYED + (result === "win" ? XP_WIN : result === "draw" ? XP_DRAW : 0);
}

// ── Letalidade: sequência de KOs e nível ────────────────────────────────────

/** Sequência de KOs sem cair: a partir de 3, +10% de dano; a partir de 5, +20% (o máximo). Perde-se ao cair. */
export const STREAK_STEPS: ReadonlyArray<{ kos: number; bonus: number }> = [
  { kos: 3, bonus: 0.1 },
  { kos: 5, bonus: 0.2 },
];
export const STREAK_BONUS_MAX = 0.2;

export function streakBonus(streak: number): number {
  let b = 0;
  for (const s of STREAK_STEPS) if (streak >= s.kos) b = s.bonus;
  return Math.min(STREAK_BONUS_MAX, b);
}

/** Bónus permanente do nível: +1% a cada 5 níveis, até +10%. */
export const LEVEL_BONUS_EVERY = 5;
export const LEVEL_BONUS_STEP = 0.01;
export const LEVEL_BONUS_MAX = 0.1;

export function levelBonus(level: number): number {
  return Math.min(LEVEL_BONUS_MAX, Math.floor(Math.max(0, level) / LEVEL_BONUS_EVERY) * LEVEL_BONUS_STEP);
}

/** Multiplicador do dano de quem bate: 1 + sequência + nível (no máximo 1,3). */
export function damageMultiplier(level: number, streak: number): number {
  return 1 + streakBonus(streak) + levelBonus(level);
}
