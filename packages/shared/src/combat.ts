/**
 * Regras de combate (dados). O servidor resolve os golpes; o cliente usa isto para as animações e o HUD.
 * Ver docs/game-design.md, secção 6.
 */

export const MAX_LIVES = 3;
export const HP_PER_LIFE = 100;

/** Golpes de mão (sem pontapés). O combo de socos é: punch_l → punch_r → hook (o último é mais forte). */
export const ATTACK_KINDS = ["punch_l", "punch_r", "hook"] as const;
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
};

export const PUNCH_COMBO: readonly AttackKind[] = ["punch_l", "punch_r", "hook"];
/** Tempo depois de um soco acabar em que o soco seguinte ainda conta para o combo. */
export const COMBO_WINDOW_MS = 450;

/**
 * Agarrar e projectar (judo e jiu-jitsu). Sai sempre que o adversário está perto e à frente no fim do windup.
 * Se o adversário também estiver a agarrar nesse momento, as duas pegas anulam-se (os dois ficam atordoados).
 */
export const GRAB = {
  range: 2.15,
  arcDeg: 130,
  windupMs: 150,
  durationMs: 700,
  damage: 35,
  /** distância a que o alvo é projectado, na direcção em que o atacante olha */
  throwDistance: 2.6,
  /** quanto tempo o alvo fica no chão */
  downMs: 1400,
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
export function moveFactorForAnim(anim: string, hand: ItemKind | "" = ""): number {
  switch (anim) {
    case "punch_l":
    case "punch_r":
    case "hook":
      return ATTACKS[anim].moveFactor;
    case "block":
      return blockMoveFactor(hand);
    case "throw":
      return THROW_ACTION.moveFactor;
    case "grab":
    case "hit":
    case "down":
    case "out":
      return 0;
    default:
      return 1;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Objectos: tudo se pode atirar (luta de bairro, tom de desenho animado, sem sangue)
// ---------------------------------------------------------------------------------------------------------------

export const ITEM_KINDS = ["pedra", "garrafa", "faca", "catana", "pau", "tabua", "bidao", "pistola", "ak", "remo", "bloco"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** Inventário: 2 lugares, qualquer objecto em qualquer um (ver inventory.ts). */

/** Velocidades dos projécteis (m/s). */
export const PROJECTILE_SPEED = { fast: 20, medium: 14, slow: 9 } as const;
/** Recuo de quem leva com um objecto (m). */
export const KNOCKBACK = { small: 0.4, normal: 0.8, big: 1.4, huge: 2.2 } as const;

export interface MeleeSpec {
  damage: number;
  /** alcance em metros, do centro do atacante */
  range: number;
  knockback: number;
  /** 1 = ritmo normal dos socos; > 1 mais rápido (a faca) */
  speed: number;
}

export interface ThrowSpec {
  damage: number;
  /** alcance máximo (Q carregado 0,6 s), em metros */
  range: number;
  /** m/s */
  speed: number;
  knockback: number;
  /** atordoamento extra de quem leva (ms); 0 = o normal de um golpe */
  stunMs: number;
  /** o cliente fá-lo rodar no ar (catana, pau, tábua, bidão) */
  spin: boolean;
  /** o cliente desenha um rasto (pedra, faca) */
  trail: boolean;
  /** ressaltos antes de parar (o bidão ressalta uma vez) */
  bounces: number;
  /** parte-se ao cair ou ao acertar (garrafa); senão fica no chão */
  breaks: boolean;
  /** vida que tira a um escudo levantado, se bater nele de frente */
  shieldCost: number;
}

export interface ShieldSpec {
  /** fracção da velocidade com o escudo levantado */
  moveFactor: number;
}

/** Arma de fogo (só nas partidas especiais): tiro instantâneo (hitscan) no servidor. Sem recarregar. */
export interface GunSpec {
  damage: number;
  /** tempo mínimo entre tiros (ms) */
  intervalMs: number;
  /** alcance (m) */
  range: number;
  /** automática: dispara enquanto J estiver premido; senão um tiro por toque */
  auto: boolean;
  /** dispersão (graus, de ponta a ponta) no primeiro tiro, quanto cresce por tiro e o máximo */
  spreadDeg: number;
  spreadPerShotDeg: number;
  spreadMaxDeg: number;
  /** quanto a dispersão volta ao normal por segundo sem disparar (graus/s) */
  spreadRecoverDegPerS: number;
}

export interface ItemSpec {
  kind: ItemKind;
  /** nome para o jogador */
  label: string;
  /**
   * Utilizações: golpes que acertam (armas) ou golpes que o escudo aguenta (vida do escudo).
   * Ao chegar a 0 o objecto parte-se. Atirado, o objecto guarda as que lhe restam. 0 = não se gasta (pedra).
   */
  durability: number;
  /** golpe com o objecto na mão (J); null = não serve para bater */
  melee: MeleeSpec | null;
  thrown: ThrowSpec;
  /** escudo (Espaço levanta-o): só o bidão e a tábua */
  shield: ShieldSpec | null;
  /** arma de fogo: `durability` são as balas; sem balas só serve para atirar (dano como o pau) */
  gun?: GunSpec;
}

const T = PROJECTILE_SPEED;
const K = KNOCKBACK;

/**
 * Tabela dos objectos. Dano dos golpes com a mão: os socos (J) passam a golpes com o objecto activo
 * (o gancho, último do combo, faz +25%).
 */
export const ITEMS: Record<ItemKind, ItemSpec> = {
  pedra: {
    kind: "pedra",
    label: "Pedra",
    durability: 0,
    melee: null,
    thrown: { damage: 10, range: 12, speed: T.fast, knockback: K.small, stunMs: 0, spin: false, trail: true, bounces: 0, breaks: false, shieldCost: 1 },
    shield: null,
  },
  garrafa: {
    kind: "garrafa",
    label: "Garrafa",
    durability: 0,
    melee: null,
    thrown: { damage: 14, range: 10, speed: T.medium, knockback: K.small, stunMs: 1000, spin: true, trail: false, bounces: 0, breaks: true, shieldCost: 1 },
    shield: null,
  },
  faca: {
    kind: "faca",
    label: "Faca",
    durability: 8,
    melee: { damage: 12, range: 1.3, knockback: 0.3, speed: 1.35 },
    thrown: { damage: 18, range: 10, speed: T.fast, knockback: 0, stunMs: 0, spin: false, trail: true, bounces: 0, breaks: false, shieldCost: 1 },
    shield: null,
  },
  catana: {
    kind: "catana",
    label: "Catana",
    durability: 6,
    melee: { damage: 30, range: 1.75, knockback: 0.9, speed: 1 },
    thrown: { damage: 25, range: 8, speed: T.medium, knockback: K.big, stunMs: 0, spin: true, trail: false, bounces: 0, breaks: false, shieldCost: 2 },
    shield: null,
  },
  pau: {
    kind: "pau",
    label: "Pau",
    durability: 5,
    melee: { damage: 15, range: 1.65, knockback: 0.85, speed: 1 },
    thrown: { damage: 12, range: 9, speed: T.medium, knockback: K.normal, stunMs: 0, spin: true, trail: false, bounces: 0, breaks: false, shieldCost: 1 },
    shield: null,
  },
  /** Ilha: remo das chatas (igual ao pau) */
  remo: {
    kind: "remo",
    label: "Remo",
    durability: 5,
    melee: { damage: 15, range: 1.65, knockback: 0.85, speed: 1 },
    thrown: { damage: 12, range: 9, speed: T.medium, knockback: K.normal, stunMs: 0, spin: true, trail: false, bounces: 0, breaks: false, shieldCost: 1 },
    shield: null,
  },
  /** Golf 2: bloco de cimento. Só para atirar: pesado, lento, curto e empurra muito. */
  bloco: {
    kind: "bloco",
    label: "Bloco",
    durability: 0,
    melee: null,
    thrown: { damage: 18, range: 5, speed: T.slow, knockback: K.huge, stunMs: 400, spin: true, trail: false, bounces: 0, breaks: false, shieldCost: 2 },
    shield: null,
  },
  tabua: {
    kind: "tabua",
    label: "Tábua",
    durability: 7,
    melee: { damage: 14, range: 1.6, knockback: 1.0, speed: 1 },
    thrown: { damage: 14, range: 6, speed: T.slow, knockback: K.big, stunMs: 500, spin: true, trail: false, bounces: 0, breaks: false, shieldCost: 2 },
    shield: { moveFactor: 0.7 },
  },
  bidao: {
    kind: "bidao",
    label: "Bidão",
    durability: 3,
    melee: { damage: 8, range: 1.4, knockback: 0.7, speed: 1 },
    thrown: { damage: 10, range: 7, speed: T.slow, knockback: K.normal, stunMs: 0, spin: true, trail: false, bounces: 1, breaks: false, shieldCost: 1 },
    shield: { moveFactor: 0.9 },
  },
  pistola: {
    kind: "pistola",
    label: "38",
    // revólver .38: 2 tambores de 6. Três tiros tiram uma vida (34 × 3 > 100).
    durability: 12,
    melee: null,
    thrown: { damage: 12, range: 9, speed: T.medium, knockback: K.normal, stunMs: 0, spin: true, trail: false, bounces: 0, breaks: false, shieldCost: 1 },
    shield: null,
    gun: { damage: 34, intervalMs: 450, range: 15, auto: false, spreadDeg: 2, spreadPerShotDeg: 0, spreadMaxDeg: 2, spreadRecoverDegPerS: 0 },
  },
  ak: {
    kind: "ak",
    label: "AK-47",
    // automática: 5 balas tiram uma vida, mas a dispersão abre a cada tiro
    durability: 30,
    melee: null,
    thrown: { damage: 12, range: 8, speed: T.medium, knockback: K.normal, stunMs: 0, spin: true, trail: false, bounces: 0, breaks: false, shieldCost: 1 },
    shield: null,
    gun: { damage: 20, intervalMs: 125, range: 18, auto: true, spreadDeg: 2, spreadPerShotDeg: 1.5, spreadMaxDeg: 12, spreadRecoverDegPerS: 24 },
  },
};

/** Tiros que cada escudo aguenta: o bidão pára 1 e parte-se, a tábua pára 4 (custo em utilizações por tiro). */
export const SHOT_SHIELD_COST: Partial<Record<ItemKind, number>> = { bidao: 3, tabua: 2 };
export function shotShieldCost(shield: ItemKind | ""): number {
  return (shield && SHOT_SHIELD_COST[shield]) || 1;
}
/** Cada tiro sobe o MAKA isto. */
export const SHOT_HEAT = 3;
/** Atordoamento de quem leva um tiro (ms). */
export const SHOT_HITSTUN_MS = 220;
/** É arma de fogo com balas? */
export function loadedGun(kind: ItemKind | "", uses: number): boolean {
  return !!kind && !!ITEMS[kind].gun && uses > 0;
}
/** Dispersão a seguir a um tiro (graus). */
export function nextSpread(kind: ItemKind, current: number): number {
  const g = ITEMS[kind].gun!;
  return Math.min(g.spreadMaxDeg, Math.max(g.spreadDeg, current) + g.spreadPerShotDeg);
}
/** Dispersão depois de `ms` sem disparar. */
export function recoverSpread(kind: ItemKind, current: number, ms: number): number {
  const g = ITEMS[kind].gun!;
  return Math.max(g.spreadDeg, current - (g.spreadRecoverDegPerS * ms) / 1000);
}

/** Arco que um escudo levantado protege (graus, à frente). */
export const SHIELD_ARC_DEG = 120;
/** Golpes à mão contra um escudo: gastam 1, ou 2 com a catana. */
export function meleeShieldCost(weapon: ItemKind | ""): number {
  return weapon === "catana" ? 2 : 1;
}

/** Atirar: carregar Q até 0,6 s aumenta o alcance; um toque rápido atira a 45% do alcance. */
export const THROW_CHARGE_MS = 600;
export const THROW_MIN_RANGE_FACTOR = 0.45;
/** Animação de atirar: o objecto sai ao fim do windup. */
export const THROW_ACTION = { windupMs: 120, durationMs: 380, moveFactor: 0.5 } as const;
/**
 * Ajuda na mira ao atirar: cone de 45° (±22,5°) à frente; o inimigo mais perto dentro dele, até ao alcance MÁXIMO
 * do objecto e sem parede pelo meio, recebe o objecto na posição em que está (sem adivinhar para onde vai).
 * Ver aim.ts (throwAim).
 */
export const THROW_AIM_ASSIST_DEG = 22.5;
/** Raio do projéctil, para a colisão. */
export const PROJECTILE_RADIUS = 0.15;
/** Compensação de latência: o servidor recua os alvos até isto, para o momento em que o cliente atirou. */
export const LAG_COMP_MAX_MS = 100;
/** Objecto atirado (ou largado) que ninguém apanha desaparece passado este tempo. */
export const LOOSE_ITEM_DESPAWN_MS = 45_000;
/** Raio a que se apanha um objecto do chão (E). */
export const ITEM_PICKUP_RANGE = 2.2;

/** Alcance de um arremesso com a carga dada (0..1). */
export function throwRange(kind: ItemKind, charge: number): number {
  const c = Math.min(1, Math.max(0, charge));
  return ITEMS[kind].thrown.range * (THROW_MIN_RANGE_FACTOR + (1 - THROW_MIN_RANGE_FACTOR) * c);
}

/** Fracção da velocidade a defender: com escudo depende dele, com os braços BLOCK_MOVE_FACTOR. */
export function blockMoveFactor(hand: ItemKind | ""): number {
  return (hand && ITEMS[hand].shield?.moveFactor) || BLOCK_MOVE_FACTOR;
}
