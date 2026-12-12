import { z } from "zod";
import { ITEM_KINDS, ITEM_PICKUP_RANGE, type ItemKind } from "./combat";

/**
 * Objectos que se apanham do chão (armas, escudos, coisas para atirar). As regras e a tabela de dano estão em
 * combat.ts (ITEMS); estes nomes ficam por compatibilidade: arma = objecto.
 */
export const WEAPON_KINDS = ITEM_KINDS;
export type WeaponKind = ItemKind;

/** Abertura do cone dos golpes com arma (graus). */
export const WEAPON_ARC_DEG = 100;
/** Multiplicador do dano no gancho (terceiro golpe do combo). */
export const WEAPON_HOOK_FACTOR = 1.25;
/** Um objecto apanhado volta a aparecer no mesmo ponto passado este tempo. */
export const WEAPON_RESPAWN_MS = 25_000;
export const WEAPON_PICKUP_RANGE = ITEM_PICKUP_RANGE;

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
