/**
 * Entidades do mundo controladas pelo servidor: carros, figurantes e a zungueira.
 * Ver docs/game-design.md, secções 3 e 4.
 */
import { z } from "zod";

// ── Carros ────────────────────────────────────────────────────────────────
/** "police": só o carro da polícia (não aparece no trânsito). */
export const VEHICLE_KINDS = ["candongueiro", "sedan", "suv", "truck", "police"] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];

/** Tamanho no chão (comprimento no sentido da marcha × largura), em metros. Usado na colisão e no visual. */
export const VEHICLE_SIZE: Record<VehicleKind, { length: number; width: number }> = {
  candongueiro: { length: 4.6, width: 2.1 },
  sedan: { length: 4.2, width: 1.9 },
  suv: { length: 4.5, width: 2.0 },
  truck: { length: 5.6, width: 2.3 },
  police: { length: 4.4, width: 2.0 },
};
/** Probabilidade de cada tipo (Luanda: muitos candongueiros). */
export const VEHICLE_WEIGHTS: Record<VehicleKind, number> = { candongueiro: 0.45, sedan: 0.25, suv: 0.2, truck: 0.1, police: 0 };
/** Ser atropelado: perde uma vida e é atirado para o lado. */
export const VEHICLE_KNOCK_DISTANCE = 2.5;

// ── Figurantes ────────────────────────────────────────────────────────────
export const PEDESTRIAN_SPEED = 1.3;
export const PEDESTRIAN_RUN_SPEED = 3.6;
/** Golpes a menos desta distância assustam os figurantes, que fogem durante PANIC_MS. */
export const PANIC_RADIUS = 10;
export const PANIC_MS = 5000;
/** Quantas aparências diferentes o cliente tem para figurantes. */
export const PEDESTRIAN_VARIANTS = 8;

// ── Zungueira ─────────────────────────────────────────────────────────────
export const ZUNGUEIRA_SPEED = 1.1;
export const ZUNGUEIRA_STOCK = 4;
/** Primeira aparição e tempo entre passagens (segundos). */
export const ZUNGUEIRA_FIRST_S = 8;
export const ZUNGUEIRA_RESPAWN_S: [number, number] = [20, 35];
/** Distância para apanhar água da zungueira ou dar água a um colega. */
export const USE_RANGE = 1.8;

export const NPC_KINDS = ["pedestrian", "zungueira"] as const;
export type NpcKind = (typeof NPC_KINDS)[number];
export const NPC_ANIMS = ["idle", "walk", "run"] as const;
export type NpcAnim = (typeof NPC_ANIMS)[number];

// ── Estado sincronizado (espelho dos Schema do game-server) ──────────────
export const NpcStateSchema = z.object({
  id: z.string(),
  kind: z.enum(NPC_KINDS),
  x: z.number(),
  z: z.number(),
  dir: z.number(),
  anim: z.enum(NPC_ANIMS),
  /** aparência (0..PEDESTRIAN_VARIANTS-1) */
  variant: z.int(),
  /** águas que a zungueira ainda tem */
  stock: z.int(),
});
export type NpcState = z.infer<typeof NpcStateSchema>;

export const VehicleStateSchema = z.object({
  id: z.string(),
  kind: z.enum(VEHICLE_KINDS),
  x: z.number(),
  z: z.number(),
  dir: z.number(),
  /** m/s, para o cliente extrapolar entre patches */
  speed: z.number(),
  /** a buzinar: travou por causa de alguém à frente */
  horn: z.boolean(),
});
export type VehicleState = z.infer<typeof VehicleStateSchema>;

/** servidor → todos: alguém apanhou, deu ou bebeu água */
export const WaterMessageSchema = z.object({
  playerId: z.string(),
  kind: z.enum(["take", "give", "drink"]),
  /** quem recebeu (kind = "give") */
  targetId: z.string().optional(),
  /** true: ficou com a garrafa na mão (já tinha as vidas cheias) */
  stored: z.boolean(),
});
export type WaterMessage = z.infer<typeof WaterMessageSchema>;
