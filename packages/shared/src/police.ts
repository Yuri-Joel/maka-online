import { z } from "zod";

/** Quando o nível de confusão (maka) chega a 100%, 5 polícias entram para dispersar e eliminar os lutadores. */
export const POLICE_COUNT = 5;
export const HEAT_MAX = 100;
export const HEAT_PER_HIT = 12;
export const HEAT_DECAY_PER_S = 2;

export const POLICE_SPEED = 4.6;
export const POLICE_DAMAGE = 35;
export const POLICE_ATTACK_RANGE = 1.45;
/** pausa entre golpes de cassetete (era 900: com vários agentes à volta, não dava para respirar) */
export const POLICE_ATTACK_COOLDOWN_MS = 1_250;
/**
 * Os agentes correm um pouco mais devagar do que os lutadores (90%): quem foge a sério escapa; quem fica a lutar
 * ou se encurrala é apanhado. À mesma velocidade, fugir não servia de nada.
 */
export const POLICE_CHASE_SPEED = 0.9;
/** quantos agentes vão atrás do mesmo lutador (os outros procuram outro) */
export const POLICE_MAX_CHASERS = 2;
/** os tiros da polícia fazem menos dano do que os dos jogadores (38: 34 → 20, AK: 20 → 12) */
export const POLICE_GUN_DAMAGE_FACTOR = 0.6;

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

/** Prender: agarrar 3 s alguém que esteja no chão ou com pouca vida (dá tempo a um amigo de vir bater no agente). */
export const ARREST_MS = 3_000;
export const ARREST_RANGE = 1.3;
export const ARREST_LOW_HP = 20;

/** Pode ser preso já? (no chão, ou com pouca vida) */
export function arrestable(p: { hp: number; out: boolean }, isDown: boolean): boolean {
  return !p.out && (isDown || p.hp <= ARREST_LOW_HP);
}

/** Farda (encodeLook): camisa da cor da polícia (a cor de destaque é a camisola), calças e boné pretos. */
export const POLICE_LOOK = "homem_forte|pele2|preta|preta|bone_preto|tenis_pretos|camisola";
export const POLICE_COLOR = "#1E3A8A";

// ── Níveis: Polícia → SIC → Militares ──────────────────────────────────────
// Quanto mais alvoroço com a polícia na rua, mais pesada é a resposta. Pontos de alvoroço (só durante o evento):
// cada agente posto KO vale 1, e cada POLICE_ESCALATE_HEAT_EVERY_MS com o MAKA a 100% vale 1.
// Ao subir de nível chegam já POLICE_ESCALATE_SPAWN agentes do nível novo; os reforços seguintes também são dele.

export type PoliceTier = 1 | 2 | 3;
export const POLICE_TIER_LABEL: Record<PoliceTier, string> = { 1: "Polícia", 2: "SIC", 3: "Militares" };
/** letras no peito/costas (o cliente desenha) */
export const POLICE_TIER_BADGE: Record<PoliceTier, string> = { 1: "P", 2: "SIC", 3: "FAA" };
/** pontos de alvoroço para chegar a cada nível */
export const POLICE_TIER_AT: Record<PoliceTier, number> = { 1: 0, 2: 4, 3: 8 };
export const POLICE_ESCALATE_HEAT_EVERY_MS = 15_000;
/** agentes que chegam quando o nível sobe */
export const POLICE_ESCALATE_SPAWN = 1;
/** agentes a mais além do policeLimit, por nível */
export const POLICE_TIER_EXTRA: Record<PoliceTier, number> = { 1: 0, 2: 0, 3: 1 };
/** vida de cada agente, por nível */
export const POLICE_TIER_HP: Record<PoliceTier, number> = { 1: 100, 2: 110, 3: 140 };
/** probabilidade de vir armado: SIC alguns (38), militares todos (AK, alguns 38) */
export const POLICE_TIER_GUN_CHANCE: Record<PoliceTier, number> = { 1: 0, 2: 0.4, 3: 1 };
export const MILITARY_AK_CHANCE = 0.7;
/** balas de um agente armado (não recarrega; sem balas passa ao cassetete) */
export const POLICE_GUN_AMMO = { pistola: 24, ak: 60 } as const;
/** os agentes armados disparam até esta fracção do alcance da arma, com calma: a 38 de X em X ms, a AK em rajadas */
export const POLICE_FIRE_RANGE_FACTOR = 0.8;
export const POLICE_PISTOL_PAUSE_MS = 1_800;
export const POLICE_AK_BURST = 2;
export const POLICE_AK_PAUSE_MS = 2_400;
/** pontaria dos agentes: erro de ±X graus antes da ajuda de mira (não são máquinas) */
export const POLICE_AIM_ERROR_DEG = 20;
/** XP por derrubar um agente, por nível (o XP_POLICE_KO é o do nível 1) */
export const POLICE_TIER_XP_FACTOR: Record<PoliceTier, number> = { 1: 1, 2: 1.5, 3: 2 };

export const POLICE_TIER_LOOK: Record<PoliceTier, string> = {
  1: POLICE_LOOK,
  // SIC: à paisana, casaco escuro e calças de ganga
  2: "homem_forte|pele3|preta|ganga|nenhum|tenis_pretos|camisola",
  // militares: farda verde tropa
  3: "homem_forte|pele2|verde|camuflado|gorro|tenis_pretos|camisola",
};
export const POLICE_TIER_COLOR: Record<PoliceTier, string> = { 1: POLICE_COLOR, 2: "#1f2937", 3: "#4d5d2f" };

export function policeTierFor(points: number): PoliceTier {
  return points >= POLICE_TIER_AT[3] ? 3 : points >= POLICE_TIER_AT[2] ? 2 : 1;
}

// ── Resgate ────────────────────────────────────────────────────────────────
// Quem é preso fica à guarda do agente que o prendeu. Se esse agente for posto KO (por qualquer um),
// os presos dele voltam ao jogo, ali ao lado, com RESCUE_HP de energia e as vidas que tinham (pelo menos 1).
export const RESCUE_HP = 50;
/** vidas infinitas: preso (ou derrubado pela polícia) fica este tempo fora e volta num ponto de nascimento */
export const POLICE_JAIL_MS = 10_000;
export const RESCUE_INVULN_MS = 2_000;
