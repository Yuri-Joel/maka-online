import { z } from "zod";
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
  /** cliente → servidor { t } e servidor → cliente "pong" { t }: medição de latência */
  ping: "ping",
  pong: "pong",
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
  kick: z.boolean().default(false),
  grab: z.boolean().default(false),
  /** guarda: true enquanto o botão está premido */
  block: z.boolean().default(false),
  /** apanhar água da zungueira, dar água a um colega ou beber a que tens na mão */
  use: z.boolean().default(false),
});
export type InputMessage = z.infer<typeof InputMessageSchema>;
/** O que o cliente pode enviar (kick, grab e block são opcionais). */
export type InputMessageIn = z.input<typeof InputMessageSchema>;

export const NicknameSchema = z
  .string()
  .trim()
  .min(2)
  .max(16)
  .regex(/^[\p{L}\p{N} _.-]+$/u, "caracteres inválidos");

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
  })
  .default({});
export type JoinOptions = z.infer<typeof JoinOptionsSchema>;

export const MatchEndedMessageSchema = z.object({
  reason: z.enum(["time_up", "team_eliminated"]),
  winner: z.enum([...TEAMS, "draw"]),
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
  kind: z.enum(["punch_l", "punch_r", "hook", "kick", "throw", "car"]),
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
});
export type HitMessage = z.infer<typeof HitMessageSchema>;
