import { QueueIdSchema } from "./queue";
import { z } from "zod";
import { GAME_MODES, RoomModeOptionsSchema, SQUAD_ORDERS } from "./modes";
import { TEAMS } from "./constants";
import { MAP_IDS } from "./maps/types";
import { WEAPON_KINDS } from "./weapons";

/** Nomes das mensagens trocadas na sala. */
export const MSG = {
  /** cliente → servidor: um input por tick */
  input: "input",
  /** servidor → cliente: a partida acabou */
  matchEnded: "match_ended",
  /** servidor → cliente: um golpe acertou (para som, partículas, números de dano) */
  hit: "hit",
  /** servidor → cliente: água apanhada, dada ou bebida */
  water: "water",
  /** servidor → cliente: projécteis (objectos atirados): spawn, hit, blocked, bounce, land */
  projectile: "projectile",
  /** cliente → servidor { t } e servidor → cliente "pong" { t }: medição de latência */
  ping: "ping",
  pong: "pong",
  /** servidor → cliente: aviso para toda a sala (p.ex. passou a todos contra todos) */
  notice: "notice",
  /** cliente → servidor: ordem do líder ao esquadrão (1 Segue-me, 2 Ataca, 3 Defende) */
  order: "order",
  /** servidor → cliente: polícia (chegou, prendeu alguém, agente KO, reforço, foi-se embora) */
  police: "police",
  /** cliente → servidor: gráficos baixos (menos figurantes a lutar) — QualityMessageSchema */
  quality: "quality",
  /** servidor → todos: tiro (rasto, clarão, "POW") — ShotMessageSchema */
  shot: "shot",
  /** servidor → cliente: inventário (apanhou, trocou de lugar, largou) — ItemEventSchema */
  item: "item",
  /** cliente ↔ servidor: chat na sala ou só para a equipa */
  chat: "chat",
} as const;

/**
 * Input do cliente, enviado a cada tick (20 Hz).
 * seq começa em 1 e cresce sempre (inputs com seq ≤ ao último são ignorados); o servidor devolve o último processado em player.lastSeq (reconciliação).
 * dx/dz: direcção do joystick em [-1, 1]; o servidor normaliza se o comprimento for > 1.
 */
export const InputMessageSchema = z.object({
  seq: z.int().min(0).max(0xffffffff), // uint32 no estado
  dx: z.number().min(-1).max(1),
  dz: z.number().min(-1).max(1),
  /** botões de acção: true só no tick em que o botão foi carregado (carregar várias vezes faz o combo) */
  punch: z.boolean(),
  grab: z.boolean().default(false),
  /** guarda: true enquanto o botão está premido */
  block: z.boolean().default(false),
  /** apanhar água da zungueira, dar água a um colega ou beber a que tens na mão */
  use: z.boolean().default(false),
  /**
   * Atirar (Q): só no tick em que se larga o botão, com a carga 0..1 (Q premido até THROW_CHARGE_MS).
   * Atira o objecto ACTIVO (na mão); se o lugar ficar vazio, o outro passa a activo.
   */
  throw: z.number().min(0).max(1).optional(),
  /**
   * Quanto o que o cliente via estava atrasado em relação ao servidor (interpolação + meia latência), em ms.
   * O servidor recua os alvos até LAG_COMP_MAX_MS para julgar o arremesso como o jogador o viu.
   */
  viewLagMs: z.number().min(0).max(2000).optional(),
  /** direcção que o jogador via (radianos), com throw ou ao disparar: guarda a diagonal ao largar as teclas */
  aimDir: z.number().min(-7).max(7).optional(),
  /** J premido (as armas automáticas disparam enquanto estiver) */
  fire: z.boolean().default(false),
  /** trocar o lugar activo (R / botão TROCA): só no tick em que se carrega */
  swap: z.boolean().default(false),
  /** largar o objecto activo no chão (G): só no tick em que se carrega */
  drop: z.boolean().default(false),
});
export type InputMessage = z.infer<typeof InputMessageSchema>;
/** O que o cliente pode enviar (grab, block, use e throw são opcionais). */
export type InputMessageIn = z.input<typeof InputMessageSchema>;


/** Código de sala privada: 6 caracteres sem ambíguos (sem I, O, 0, 1). */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Código de sala aleatório (6 caracteres de ROOM_CODE_ALPHABET). */
export function randomRoomCode(rand: () => number = Math.random): string {
  let s = "";
  for (let i = 0; i < 6; i++) s += ROOM_CODE_ALPHABET[Math.floor(rand() * ROOM_CODE_ALPHABET.length)];
  return s;
}
export const RoomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{6}$/, "código inválido");

/**
 * Opções enviadas em joinOrCreate / create / join.
 * roomCode: os jogadores com o mesmo código vão para a mesma sala (o servidor usa filterBy(["roomCode"])).
 * Sem código, vão para a sala pública.
 */
export const JoinOptionsSchema = z
  .object({
    team: z.enum(TEAMS).optional(),
    /** só conta para quem cria a sala */
    mapId: z.enum(MAP_IDS).optional(),
    roomCode: RoomCodeSchema.optional(),
    /** só conta para quem cria a sala: os golpes e os objectos atirados também acertam nos colegas */
    friendlyFire: z.boolean().optional(),
    /** entrada rápida (salas abertas, sem código) */
    public: z.boolean().optional(),
    /** nível agrupado (levelBand): a entrada rápida tenta primeiro salas com jogadores parecidos */
    band: z.int().min(0).max(50).optional(),
    /** obsoleto: agora há armas de fogo em todas as partidas (ignorado) */
    firearms: z.boolean().optional(),
    /** a vez na fila de espera (servidor cheio): o mesmo em todas as tentativas (queue.ts) */
    queueId: QueueIdSchema.optional(),
  })
  .extend(RoomModeOptionsSchema.shape)
  .default({});
export type JoinOptions = z.infer<typeof JoinOptionsSchema>;

export const ScoreLineSchema = z.object({
  uid: z.string(),
  id: z.string(),
  name: z.string(),
  team: z.enum(TEAMS),
  kos: z.int(),
  downs: z.int(),
  bot: z.boolean(),
  /** XP ganho nesta partida (KOs + jogar + ganhar); 0 nos bots */
  xp: z.int(),
  /** grupo por que jogou (id e nome), se tinha */
  crewId: z.string().optional(),
  crew: z.string().optional(),
});

export const MatchEndedMessageSchema = z.object({
  /** time_up: acabaram os 5 min; team_eliminated: uma equipa ficou sem ninguém de pé; last_standing: só sobrou um */
  reason: z.enum(["time_up", "team_eliminated", "last_standing", "all_arrested"]),
  /** "player" em todos contra todos (ver winnerId); "crew" quando ganha um grupo (winnerCrewId, winnerCrew) */
  winner: z.enum([...TEAMS, "draw", "player", "crew"]),
  winnerId: z.string().optional(),
  winnerCrewId: z.string().optional(),
  winnerCrew: z.string().optional(),
  mode: z.enum(GAME_MODES),
  /** KOs de cada um, do melhor para o pior */
  scores: z.array(ScoreLineSchema),
  /** sala para a próxima partida: quem carregar em "Novo jogo" vai para lá, com os mesmos colegas */
  nextRoomCode: RoomCodeSchema,
});
export type MatchEndedMessage = z.infer<typeof MatchEndedMessageSchema>;

export const PingMessageSchema = z.object({ t: z.number() });
export type PingMessage = z.infer<typeof PingMessageSchema>;

export const HitMessageSchema = z.object({
  attackerId: z.string(),
  targetId: z.string(),
  /** "car": atropelado (attackerId é o id do carro) */
  /** "throw": projecção (agarrar); "projectile": objecto atirado (weapon diz qual) */
  kind: z.enum(["punch_l", "punch_r", "hook", "throw", "projectile", "car", "shot"]),
  damage: z.number(),
  blocked: z.boolean(),
  /** o alvo perdeu uma vida com este golpe */
  lifeLost: z.boolean(),
  /** o alvo ficou sem vidas (eliminado) */
  eliminated: z.boolean(),
  x: z.number(),
  z: z.number(),
  /** golpe dado com uma arma */
  weapon: z.enum(WEAPON_KINDS).optional(),
  /** a arma partiu-se com este golpe */
  weaponBroke: z.boolean().optional(),
  /** o escudo do alvo partiu-se com este golpe */
  shieldBroke: z.boolean().optional(),
});
export type HitMessage = z.infer<typeof HitMessageSchema>;

/**
 * Projécteis (servidor → todos). O cliente desenha-os sozinho a partir do spawn (linha recta à velocidade dada)
 * até receber hit, blocked ou land; bounce muda a direcção (o bidão ressalta uma vez).
 */
export const ProjectileMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("spawn"),
    id: z.int(),
    item: z.enum(WEAPON_KINDS),
    ownerId: z.string(),
    x: z.number(),
    z: z.number(),
    /** direcção (vector unitário) */
    dx: z.number(),
    dz: z.number(),
    speed: z.number(),
    /** distância até cair */
    range: z.number(),
  }),
  z.object({ type: z.literal("hit"), id: z.int(), targetId: z.string(), x: z.number(), z: z.number() }),
  z.object({
    type: z.literal("blocked"),
    id: z.int(),
    targetId: z.string(),
    x: z.number(),
    z: z.number(),
    /** o escudo partiu-se com este */
    shieldBroke: z.boolean(),
  }),
  z.object({
    type: z.literal("bounce"),
    id: z.int(),
    x: z.number(),
    z: z.number(),
    dx: z.number(),
    dz: z.number(),
    speed: z.number(),
    range: z.number(),
  }),
  z.object({
    type: z.literal("land"),
    id: z.int(),
    x: z.number(),
    z: z.number(),
    /** partiu-se (garrafa): não fica no chão */
    broke: z.boolean(),
  }),
]);
export type ProjectileMessage = z.infer<typeof ProjectileMessageSchema>;

/** servidor → todos */
export const NoticeMessageSchema = z.object({
  kind: z.enum(["mode_switched", "bot_leader", "match_started", "firearms_match", "firearms_spawned", "bots_joined"]),
  text: z.string(),
});
export type NoticeMessage = z.infer<typeof NoticeMessageSchema>;

/** cliente → servidor: ordem ao esquadrão */
export const OrderMessageSchema = z.object({ order: z.enum(SQUAD_ORDERS) });
export type OrderMessage = z.infer<typeof OrderMessageSchema>;

/**
 * MSG.police. start: o MAKA chegou a 100% (carro com sirene em x, z; wantedId = o procurado; count = agentes).
 * arrest: policeId prendeu targetId (sai da partida e fica a ver). ko: um agente caiu (por attackerId).
 * reinforce: chegou um agente de reforço. leave: a polícia foi-se embora.
 */
export const PoliceMessageSchema = z.object({
  type: z.enum(["start", "hold", "arrest", "ko", "reinforce", "leave", "rescue", "escalate", "release"]),
  policeId: z.string().optional(),
  targetId: z.string().optional(),
  attackerId: z.string().optional(),
  wantedId: z.string().optional(),
  count: z.int().optional(),
  x: z.number().optional(),
  z: z.number().optional(),
  /** escalate: o nível novo (2 = SIC, 3 = militares) */
  tier: z.int().min(1).max(3).optional(),
  /** rescue / release: quem voltou ao jogo */
  freed: z.array(z.string()).optional(),
  /** arrest com vidas infinitas: daqui a quanto tempo o preso volta (ms) */
  jailMs: z.int().optional(),
});
export type PoliceMessage = z.infer<typeof PoliceMessageSchema>;

/** Tiro (servidor → todos): de (x0,z0) até onde parou (x1,z1); targetId se acertou em alguém. */
export const ShotMessageSchema = z.object({
  shooterId: z.string(),
  weapon: z.enum(["pistola", "ak"]),
  x0: z.number(),
  z0: z.number(),
  x1: z.number(),
  z1: z.number(),
  targetId: z.string().optional(),
  /** parado por um escudo */
  blocked: z.boolean().optional(),
  ammo: z.int().min(0),
});
export type ShotMessage = z.infer<typeof ShotMessageSchema>;

/** Cliente → servidor: os gráficos deste jogador estão em baixo (o servidor põe menos figurantes a lutar). */
export const QualityMessageSchema = z.object({ low: z.boolean() });
export type QualityMessage = z.infer<typeof QualityMessageSchema>;

export const CHAT_MAX_LEN = 160;
export const ChatChannelSchema = z.enum(["room", "team"]);
export type ChatChannel = z.infer<typeof ChatChannelSchema>;

/** Cliente → servidor: mensagem de chat na sala ou só para a equipa. */
export const ChatInputSchema = z.object({
  text: z.string().trim().min(1).max(CHAT_MAX_LEN),
  channel: ChatChannelSchema.default("room"),
});
export type ChatInput = z.infer<typeof ChatInputSchema>;

/** Servidor → clientes: mensagem de chat validada. */
export const ChatMessageSchema = z.object({
  id: z.string(),
  senderId: z.string(),
  senderName: z.string(),
  team: z.enum(TEAMS),
  channel: ChatChannelSchema,
  text: z.string(),
  ts: z.number(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;
