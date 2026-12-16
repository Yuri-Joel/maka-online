/**
 * Amigos: pedidos, aceitar/recusar, bloquear, presença (online / em jogo) e convites para a sala.
 *
 * Na base de dados (Friendship) há uma linha por par ordenado (requesterId → addresseeId):
 *  - pending: requester pediu, addressee ainda não respondeu
 *  - accepted: são amigos (uma só linha, a do pedido original)
 *  - blocked: requester bloqueou addressee (pode haver as duas, se os dois se bloquearem)
 * As regras de transição estão aqui, em funções puras; a api só as aplica.
 */
import { z } from "zod";
import { AvatarConfigSchema } from "./avatar";
import { MAP_IDS } from "./maps/types";

export const FRIENDSHIP_STATUSES = ["pending", "accepted", "blocked"] as const;
export type FriendshipStatus = (typeof FRIENDSHIP_STATUSES)[number];

export interface FriendshipRow {
  requesterId: string;
  addresseeId: string;
  status: FriendshipStatus;
}

/** Como "eu" vejo o outro jogador. */
export type Relation =
  | "none"
  | "friends"
  /** eu pedi, ele ainda não respondeu */
  | "outgoing"
  /** ele pediu, eu ainda não respondi */
  | "incoming"
  /** eu bloqueei-o */
  | "blocked"
  /** ele bloqueou-me (não lhe dizemos: para ele parece "none", mas os pedidos não passam) */
  | "blocked_by";

export const MAX_FRIENDS = 200;
export const PLAYER_SEARCH_MIN = 2;
export const PLAYER_SEARCH_LIMIT = 10;
/** Um convite à mesma pessoa no máximo a cada 10 s. */
export const INVITE_COOLDOWN_MS = 10_000;

/** Relação a partir das linhas entre os dois (em qualquer sentido). O bloqueio ganha a tudo. */
export function relationOf(rows: readonly FriendshipRow[], me: string, other: string): Relation {
  const mine = rows.find((r) => r.requesterId === me && r.addresseeId === other);
  const theirs = rows.find((r) => r.requesterId === other && r.addresseeId === me);
  if (mine?.status === "blocked") return "blocked";
  if (theirs?.status === "blocked") return "blocked_by";
  if (mine?.status === "accepted" || theirs?.status === "accepted") return "friends";
  if (mine?.status === "pending") return "outgoing";
  if (theirs?.status === "pending") return "incoming";
  return "none";
}

/** O que acontece quando "eu" peço amizade, conforme a relação. */
export type RequestOutcome =
  /** cria o pedido */
  | "create"
  /** ele já me tinha pedido: ficam amigos logo */
  | "accept"
  /** já pedi ou já somos amigos: não muda nada */
  | "noop"
  /** há um bloqueio (de qualquer lado) */
  | "forbidden";

export function requestOutcome(rel: Relation): RequestOutcome {
  switch (rel) {
    case "none":
      return "create";
    case "incoming":
      return "accept";
    case "outgoing":
    case "friends":
      return "noop";
    case "blocked":
    case "blocked_by":
      return "forbidden";
  }
}

/** Para o outro jogador, "ele bloqueou-me" parece não haver relação (não se revela quem bloqueou). */
export function visibleRelation(rel: Relation): Exclude<Relation, "blocked_by"> {
  return rel === "blocked_by" ? "none" : rel;
}

// ---------------------------------------------------------------- presença

export const PRESENCE_STATUSES = ["offline", "online", "in_match"] as const;
export type PresenceStatus = (typeof PRESENCE_STATUSES)[number];
/** O browser diz "estou aqui" a cada 20 s; sem notícias durante 45 s fica offline. */
export const PRESENCE_HEARTBEAT_MS = 20_000;
export const PRESENCE_TTL_S = 45;
/** Em jogo: o game-server marca ao entrar e apaga ao sair (com folga para a partida de 5 min). */
export const MATCH_PRESENCE_TTL_S = 420;

export interface Presence {
  status: PresenceStatus;
  /** código da sala, se estiver em jogo (os amigos podem ir lá ter) */
  roomCode?: string;
}

/**
 * Junta as duas fontes: em jogo ganha a online. `match` é o código da sala, ou outra marca
 * (p.ex. "1") numa sala sem código (entrada rápida), que não se pode partilhar.
 */
export function combinePresence(online: boolean, match: string | null | undefined): Presence {
  if (match) return /^[A-Z0-9]{6}$/.test(match) ? { status: "in_match", roomCode: match } : { status: "in_match" };
  return { status: online ? "online" : "offline" };
}

/** Chaves no Redis, iguais na api e no game-server. */
export const presenceKeys = {
  online: (playerId: string) => `maka:online:${playerId}`,
  match: (playerId: string) => `maka:match:${playerId}`,
  /** canal pub/sub das notificações de um jogador (para várias instâncias da api) */
  notify: "maka:notify",
};

// ---------------------------------------------------------------- REST

const RoomCodeSchema = z.string().regex(/^[A-Z0-9]{6}$/);

export const PlayerCardSchema = z.object({
  id: z.string(),
  nickname: z.string(),
  level: z.int(),
  avatar: AvatarConfigSchema,
});
export type PlayerCard = z.infer<typeof PlayerCardSchema>;

export const FriendEntrySchema = PlayerCardSchema.extend({
  presence: z.object({ status: z.enum(PRESENCE_STATUSES), roomCode: RoomCodeSchema.optional() }),
});
export type FriendEntry = z.infer<typeof FriendEntrySchema>;

/** GET /friends */
export const FriendsResponseSchema = z.object({
  friends: z.array(FriendEntrySchema),
  /** pedidos que recebi */
  incoming: z.array(PlayerCardSchema),
  /** pedidos que fiz */
  outgoing: z.array(PlayerCardSchema),
  blocked: z.array(PlayerCardSchema),
});
export type FriendsResponse = z.infer<typeof FriendsResponseSchema>;

/** GET /players/search?q= */
export const PlayerSearchResponseSchema = z.object({
  players: z.array(PlayerCardSchema.extend({ relation: z.enum(["none", "friends", "outgoing", "incoming", "blocked"]) })),
});
export type PlayerSearchResponse = z.infer<typeof PlayerSearchResponseSchema>;

/** POST /friends/requests */
export const FriendRequestBodySchema = z.object({ playerId: z.string().min(1).max(64) });
/** Resposta de POST /friends/requests */
export const FriendRequestResponseSchema = z.object({ relation: z.enum(["friends", "outgoing"]) });

/** POST /invites: convidar um amigo para a sala onde estou */
export const InviteBodySchema = z.object({
  playerId: z.string().min(1).max(64),
  roomCode: RoomCodeSchema,
  mapId: z.enum(MAP_IDS).optional(),
});
export type InviteBody = z.infer<typeof InviteBodySchema>;

// ---------------------------------------------------------------- tempo real (WebSocket /ws na api)

/** Servidor → browser */
export const NotificationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("friend_request"), from: PlayerCardSchema }),
  z.object({ type: z.literal("friend_accepted"), from: PlayerCardSchema }),
  z.object({ type: z.literal("friend_removed"), playerId: z.string() }),
  z.object({
    type: z.literal("invite"),
    from: PlayerCardSchema,
    roomCode: RoomCodeSchema,
    mapId: z.enum(MAP_IDS).optional(),
  }),
  /** um amigo convidou-me para o grupo dele */
  z.object({
    type: z.literal("crew_invite"),
    from: PlayerCardSchema,
    crewId: z.string(),
    crewName: z.string(),
  }),
  z.object({
    type: z.literal("presence"),
    playerId: z.string(),
    status: z.enum(PRESENCE_STATUSES),
    roomCode: RoomCodeSchema.optional(),
  }),
]);
export type Notification = z.infer<typeof NotificationSchema>;

/** Browser → servidor: só o sinal de vida. */
export const ClientRealtimeSchema = z.object({ type: z.literal("heartbeat") });
