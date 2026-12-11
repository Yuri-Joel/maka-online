/**
 * Regras de combate (dados). O servidor resolve os golpes; o cliente usa isto para as animações e o HUD.
 * Ver docs/game-design.md, secção 6.
 */

export const MAX_LIVES = 3;
export const HP_PER_LIFE = 100;

/** Golpes de mão e pé. O combo de socos é: punch_l → punch_r → hook (o último é mais forte). */
export const ATTACK_KINDS = ["punch_l", "punch_r", "hook", "kick"] as const;
export type AttackKind = (typeof ATTACK_KINDS)[number];

export interface AttackSpec {
  damage: number;
  /** alcance em metros, medido do centro do atacante */
  range: number;
  /** abertura do cone à frente do atacante, em graus */
  arcDeg: number;
  /** tempo até ao impacto */
  windupMs: number;
  /** duração total do golpe (inclui o windup) */
  durationMs: number;
  /** recuo aplicado ao alvo, em metros */
  knockback: number;
  /** tempo que o alvo fica atordoado (sem agir) */
  hitstunMs: number;
  /** fracção da velocidade com que o atacante se pode mexer durante o golpe */
  moveFactor: number;
}

export const ATTACKS: Record<AttackKind, AttackSpec> = {
  punch_l: { damage: 7, range: 1.25, arcDeg: 80, windupMs: 90, durationMs: 260, knockback: 0.15, hitstunMs: 220, moveFactor: 0.3 },
  punch_r: { damage: 7, range: 1.25, arcDeg: 80, windupMs: 90, durationMs: 260, knockback: 0.15, hitstunMs: 220, moveFactor: 0.3 },
  hook: { damage: 14, range: 1.35, arcDeg: 100, windupMs: 160, durationMs: 420, knockback: 0.9, hitstunMs: 380, moveFactor: 0.15 },
  kick: { damage: 15, range: 1.6, arcDeg: 70, windupMs: 200, durationMs: 520, knockback: 1.0, hitstunMs: 380, moveFactor: 0 },
};

export const PUNCH_COMBO: readonly AttackKind[] = ["punch_l", "punch_r", "hook"];
/** Tempo depois de um soco acabar em que o soco seguinte ainda conta para o combo. */
export const COMBO_WINDOW_MS = 450;

/**
 * Agarrar e projectar (judo e jiu-jitsu). Sai sempre que o adversário está perto e à frente no fim do windup.
 * Se o adversário também estiver a agarrar nesse momento, as duas pegas anulam-se (os dois ficam atordoados).
 */
export const GRAB = {
  range: 1.15,
  arcDeg: 70,
  windupMs: 250,
  durationMs: 700,
  damage: 18,
  /** distância a que o alvo é projectado, na direcção em que o atacante olha */
  throwDistance: 2.2,
  /** quanto tempo o alvo fica no chão */
  downMs: 1200,
  /** atordoamento quando duas pegas se anulam */
  clashStunMs: 300,
} as const;

/** Guarda com os braços: menos dano, mais devagar e sem atacar. Só protege golpes de frente. */
export const BLOCK_DAMAGE_FACTOR = 0.3;
export const BLOCK_MOVE_FACTOR = 0.4;
export const BLOCK_HITSTUN_FACTOR = 0.4;

/** Depois de perder uma vida: fica no chão e volta a levantar-se noutro ponto de nascimento. */
export const LIFE_LOST_DOWN_MS = 2000;
/** Invulnerável ao levantar (evita apanhar golpes no chão sem parar). */
export const GETUP_INVULN_MS = 800;

/**
 * Fracção da velocidade com que se anda em cada animação. É a mesma regra do servidor;
 * o cliente usa-a na previsão do movimento local.
 */
export function moveFactorForAnim(anim: string): number {
  switch (anim) {
    case "punch_l":
    case "punch_r":
    case "hook":
    case "kick":
      return ATTACKS[anim].moveFactor;
    case "block":
      return BLOCK_MOVE_FACTOR;
    case "grab":
    case "hit":
    case "down":
    case "out":
      return 0;
    default:
      return 1;
  }
}
