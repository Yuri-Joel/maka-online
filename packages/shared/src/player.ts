import { z } from "zod";
import { ANIMS, MATCH_PHASES, TEAMS } from "./constants";
import { MAP_IDS } from "./maps/types";
import { NpcStateSchema, VehicleStateSchema } from "./world";
import { WEAPON_KINDS, WeaponDropStateSchema } from "./weapons";

/**
 * Forma do estado de um jogador como o cliente o vê (espelho do Schema do Colyseus no game-server).
 * dir: ângulo em radianos no plano XZ, 0 = a olhar para +Z, calculado com atan2(dx, dz).
 */
export const PlayerStateSchema = z.object({
  id: z.string(),
  name: z.string(),
  x: z.number(),
  z: z.number(),
  dir: z.number(),
  anim: z.enum(ANIMS),
  team: z.enum(TEAMS),
  /** último input.seq aplicado pelo servidor */
  lastSeq: z.int(),
  /** false durante a janela de reconexão */
  connected: z.boolean(),
  /** vida da vida actual: 0..HP_PER_LIFE */
  hp: z.number(),
  /** vidas que restam: 0..MAX_LIVES */
  lives: z.int(),
  /** sem vidas: fora até ao fim da partida */
  out: z.boolean(),
  /** tem uma garrafa de água na mão (para dar a um colega ou beber depois) */
  water: z.boolean(),
  /** arma na mão; "" sem arma */
  weapon: z.enum(["", ...WEAPON_KINDS]),
  /** golpes que a arma ainda aguenta */
  weaponUses: z.int(),
  /** muda a cada nova acção (golpe, agarrar, levar um golpe), para o cliente recomeçar a animação */
  actionId: z.int(),
});
export type PlayerState = z.infer<typeof PlayerStateSchema>;

export const StreetStateSchema = z.object({
  phase: z.enum(MATCH_PHASES),
  /** milissegundos que faltam (começa em 300 000) */
  timeLeftMs: z.number(),
  mapId: z.enum(MAP_IDS),
  npcs: z.record(z.string(), NpcStateSchema),
  vehicles: z.record(z.string(), VehicleStateSchema),
  /** armas no chão */
  weapons: z.record(z.string(), WeaponDropStateSchema),
  /** nível de confusão (MAKA), 0..HEAT_MAX: sobe com cada golpe que acerta e desce com o tempo */
  heat: z.number(),
  /** vencedor quando phase = "ended"; "" durante a partida */
  winner: z.enum(["", "red", "blue", "draw"]),
  players: z.record(z.string(), PlayerStateSchema),
});
export type StreetState = z.infer<typeof StreetStateSchema>;
