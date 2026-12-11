import { z } from "zod";

export const WEAPON_KINDS = ["catana", "garrafa", "pau"] as const;
export type WeaponKind = (typeof WEAPON_KINDS)[number];

/**
 * Com uma arma na mão, os socos (J) passam a ser golpes com a arma: o dano, o alcance e o recuo vêm daqui
 * (o gancho, último do combo, faz +25%). Cada golpe que acerta gasta uma utilização; a zero, a arma parte-se.
 */
export interface WeaponSpec {
  kind: WeaponKind;
  label: string;
  damage: number;
  /** alcance em metros, do centro do atacante */
  range: number;
  /** golpes que acertam até a arma se partir */
  durability: number;
  /** recuo do alvo, em metros */
  knockback: number;
}

/** Abertura do cone dos golpes com arma (graus). */
export const WEAPON_ARC_DEG = 100;
/** Multiplicador do dano no gancho (terceiro golpe do combo). */
export const WEAPON_HOOK_FACTOR = 1.25;
/** Uma arma apanhada volta a aparecer no mesmo sítio passado este tempo. */
export const WEAPON_RESPAWN_MS = 25_000;

export const WEAPON_SPECS: Record<WeaponKind, WeaponSpec> = {
  catana: {
    kind: "catana",
    label: "Catana",
    damage: 28,
    range: 1.75,
    durability: 6,
    knockback: 0.7,
  },
  garrafa: {
    kind: "garrafa",
    label: "Garrafa de Vidro",
    damage: 24,
    range: 1.4,
    durability: 2,
    knockback: 0.9,
  },
  pau: {
    kind: "pau",
    label: "Pau",
    damage: 19,
    range: 1.65,
    durability: 5,
    knockback: 0.85,
  },
};

export const WEAPON_PICKUP_RANGE = 1.6;

export const WeaponDropSchema = z.object({
  id: z.string(),
  kind: z.enum(WEAPON_KINDS),
  x: z.number(),
  z: z.number(),
});
export type WeaponDrop = z.infer<typeof WeaponDropSchema>;

/** Arma no chão, como o cliente a vê (espelho do Schema WeaponDrop no game-server). */
export const WeaponDropStateSchema = WeaponDropSchema;
export type WeaponDropState = WeaponDrop;

/** Pontos das armas no bairro (MapDef.weaponSpawns). */
export const BAIRRO_WEAPON_SPAWNS: readonly { id: string; kind: WeaponKind; x: number; z: number }[] = [
  { id: "wp-catana-1", kind: "catana", x: -8, z: -2.5 },
  { id: "wp-pau-1", kind: "pau", x: -2, z: -8 },
  { id: "wp-garrafa-1", kind: "garrafa", x: 6.5, z: 11 },
  { id: "wp-catana-2", kind: "catana", x: 17, z: -8 },
  { id: "wp-pau-2", kind: "pau", x: -18, z: 11 },
  { id: "wp-garrafa-2", kind: "garrafa", x: -8, z: 22 },
];
