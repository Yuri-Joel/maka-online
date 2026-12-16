import { z } from "zod";

/** Quando o nível de confusão (maka) chega a 100%, 5 polícias entram para dispersar e eliminar os lutadores. */
export const POLICE_COUNT = 5;
export const HEAT_MAX = 100;
export const HEAT_PER_HIT = 12;
export const HEAT_DECAY_PER_S = 2;

export const POLICE_SPEED = 4.6;
export const POLICE_DAMAGE = 35;
export const POLICE_ATTACK_RANGE = 1.45;
export const POLICE_ATTACK_COOLDOWN_MS = 900;

export const POLICE_ANIMS = ["idle", "walk", "run", "punch_r"] as const;
export type PoliceAnim = (typeof POLICE_ANIMS)[number];

export const PoliceStateSchema = z.object({
  id: z.string(),
  x: z.number(),
  z: z.number(),
  dir: z.number(),
  anim: z.enum(POLICE_ANIMS),
});
export type PoliceState = z.infer<typeof PoliceStateSchema>;

/** 5 pontos de entrada da polícia (avenida e estrada de terra). */
export const POLICE_SPAWN_POINTS: readonly { x: number; z: number }[] = [
  { x: -18, z: 25 },
  { x: -6, z: 25 },
  { x: 6, z: 25 },
  { x: 18, z: 25 },
  { x: 31, z: 14 },
];

// ── Evento da polícia no servidor (passo 5) ─────────────────────────────────
// Quando o MAKA chega a 100%, chega um carro da polícia com sirene e saem agentes. Vão primeiro ao PROCURADO
// (quem mais bateu nos últimos tempos), batem com o cassetete e prendem quem estiver no chão ou fraco.

/** No máximo 8 agentes na rua ao mesmo tempo… */
export const POLICE_MAX = 8;
/** …e 1 por cada 2 lutadores em lutas pequenas; em lutas grandes chegam reforços até POLICE_MAX. */
export const POLICE_PER_FIGHTERS = 2;

/** Quantos agentes podem estar na rua com `fighters` lutadores de pé. */
export function policeLimit(fighters: number): number {
  const f = Math.max(0, fighters);
  if (f <= 6) return Math.max(1, Math.ceil(f / POLICE_PER_FIGHTERS));
  return Math.min(POLICE_MAX, f - 3);
}

/** Vida de um agente (uma só: ao chegar a 0 fica KO e é levado). */
export const POLICE_HP = 100;
/** Probabilidade de um agente vir com escudo (a tábua: protege 120° à frente). */
export const POLICE_SHIELD_CHANCE = 0.35;
/** Cassetete (o pau) e escudo; não se gastam nas mãos da polícia e não ficam no chão. */
export const POLICE_BATON = "pau" as const;
export const POLICE_SHIELD = "tabua" as const;
export const POLICE_ITEM_USES = 250;
/** A polícia pensa 10 vezes por segundo. */
export const POLICE_AI_HZ = 10;
/** Pôr um agente KO aumenta o MAKA… */
export const POLICE_KO_HEAT = 25;
/** …e chega um reforço 20 s depois. */
export const POLICE_REINFORCE_MS = 20_000;
/** Um agente KO fica no chão este tempo antes de ser levado. */
export const POLICE_DOWN_REMOVE_MS = 3_000;
/** A polícia fica pelo menos 30 s; depois vai-se embora quando o MAKA descer abaixo disto. */
export const POLICE_MIN_EVENT_MS = 30_000;
export const POLICE_LEAVE_HEAT = 20;

/** Prender: agarrar 2 s alguém que esteja no chão ou com pouca vida. */
export const ARREST_MS = 2_000;
export const ARREST_RANGE = 1.3;
export const ARREST_LOW_HP = 30;

/** Pode ser preso já? (no chão, ou com pouca vida) */
export function arrestable(p: { hp: number; out: boolean }, isDown: boolean): boolean {
  return !p.out && (isDown || p.hp <= ARREST_LOW_HP);
}

/** Farda (encodeLook): camisa da cor da polícia (a cor de destaque é a camisola), calças e boné pretos. */
export const POLICE_LOOK = "homem_forte|pele2|preta|preta|bone_preto|tenis_pretos|camisola";
export const POLICE_COLOR = "#1E3A8A";
