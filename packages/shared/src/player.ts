import { z } from "zod";
import { ANIMS, MATCH_PHASES, TEAMS } from "./constants";
import { GAME_MODES } from "./modes";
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
  /** figurante (neutro para todos; ver crowd.ts) e o papel dele */
  npc: z.boolean(),
  npcRole: z.enum(["", "calm", "brawler", "runner", "thrower"]),
  /** lugar ACTIVO do inventário (na mão); "" vazio. Ver inventory.ts */
  weapon: z.enum(["", ...WEAPON_KINDS]),
  /** utilizações que o objecto activo ainda aguenta (golpes, vida do escudo ou balas) */
  weaponUses: z.int(),
  /** quantos objectos iguais no lugar activo (pedras: até 3) */
  weaponCount: z.int(),
  /** lugar GUARDADO (às costas ou à cintura); "" vazio */
  pocket: z.enum(["", ...WEAPON_KINDS]),
  pocketUses: z.int(),
  pocketCount: z.int(),
  /** aparência em forma curta (encodeLook); vazio = escolhida pelo nome */
  look: z.string(),
  /** id da conta (Player.id da api), para "Adicionar amigo" no fim da partida */
  uid: z.string(),
  /** grupo por que joga (id e nome; "" sozinho). Do mesmo grupo = do mesmo lado. */
  crewId: z.string(),
  crewName: z.string(),
  /** KOs que fez (tirou uma vida a um inimigo) e que sofreu */
  kos: z.int(),
  downs: z.int(),
  /** ordem de entrada: a cor em todos contra todos (FFA_COLORS) */
  slot: z.int(),
  bot: z.boolean(),
  /** id (na sala) do líder do esquadrão; "" para quem não é bot de esquadrão */
  leaderId: z.string(),
  /** nível do jogador (do bilhete de jogo; 1 nos bots e convidados sem XP) */
  level: z.int(),
  /** KOs seguidos sem cair (bónus de dano a partir de 3) */
  streak: z.int(),
  /** XP dos KOs desta partida (o de ganhar soma-se no fim) */
  matchXp: z.int(),
  /** agente da polícia (controlado pelo servidor; não conta para equipas nem pontuações) */
  police: z.boolean(),
  /** nível do agente: 1 polícia, 2 SIC, 3 militares (0 = não é agente) */
  policeTier: z.int().min(0).max(3),
  /** foi preso: saiu da partida e está a ver */
  arrested: z.boolean(),
  /** muda a cada nova acção (golpe, agarrar, levar um golpe), para o cliente recomeçar a animação */
  actionId: z.int(),
});
export type PlayerState = z.infer<typeof PlayerStateSchema>;

export const StreetStateSchema = z.object({
  phase: z.enum(MATCH_PHASES),
  mode: z.enum(GAME_MODES),
  /** código da sala ("" se não tem) */
  roomCode: z.string(),
  /** polícia na rua (o MAKA chegou a 100%) */
  /** partida especial com armas de fogo */
  firearms: z.boolean(),
  policeActive: z.boolean(),
  policeTier: z.int().min(0).max(3),
  /** vidas infinitas (cai-se e volta-se; a partida dura sempre os 5 minutos) */
  infiniteLives: z.boolean(),
  /** id do PROCURADO ("" sem polícia) */
  wantedId: z.string(),
  /** contagem antes de começar (phase = "waiting"), em ms */
  countdownMs: z.number(),
  /** jogadores por equipa (modo team) ou bots por líder (squads) */
  teamSize: z.int(),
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
  winner: z.enum(["", "red", "blue", "draw", "player", "crew"]),
  players: z.record(z.string(), PlayerStateSchema),
});
export type StreetState = z.infer<typeof StreetStateSchema>;
