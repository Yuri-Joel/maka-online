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
