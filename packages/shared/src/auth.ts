import { z } from "zod";
import { AvatarConfigSchema } from "./avatar";
import { NicknameSchema } from "./nickname";
import { CrewClaimSchema } from "./crews";

/** Cookie httpOnly com o JWT, definido pela api e lido pelo game-server. */
export const AUTH_COOKIE = "maka_token";
export const JWT_ISSUER = "maka-api";
export const JWT_AUDIENCE = "maka";
/** audiência dos tokens entre servidores (game-server → api) */
export const JWT_SERVICE_AUDIENCE = "maka-internal";

export const TokenClaimsSchema = z.object({
  sub: z.string().min(1), // Player.id
  nickname: z.string(),
  guest: z.boolean(),
  /** aparência em forma curta (encodeLook); só no bilhete de jogo */
  look: z.string().max(200).optional(),
  /** nível do jogador; só no bilhete de jogo (bónus de dano e matchmaking) */
  level: z.int().min(1).max(999).optional(),
  /** grupo por que joga (o activo); só no bilhete de jogo */
  crew: CrewClaimSchema.optional(),
});
export type TokenClaims = z.infer<typeof TokenClaimsSchema>;

export const GuestAuthBodySchema = z
  .object({
    nickname: NicknameSchema.optional(),
  })
  .default({});
export type GuestAuthBody = z.infer<typeof GuestAuthBodySchema>;

export const PublicPlayerSchema = z.object({
  id: z.string(),
  nickname: z.string(),
  isGuest: z.boolean(),
  createdAt: z.string(),
  xp: z.int(),
  level: z.int(),
  avatar: AvatarConfigSchema,
  /** província (id de PROVINCES) ou null */
  province: z.string().nullable(),
  /** KOs e vitórias de sempre */
  kos: z.int(),
  wins: z.int(),
});
export type PublicPlayer = z.infer<typeof PublicPlayerSchema>;

/** Resposta de POST /auth/guest e GET /me */
export const MeResponseSchema = z.object({ player: PublicPlayerSchema });
export type MeResponse = z.infer<typeof MeResponseSchema>;

/** PATCH /me: muda o nickname (e volta a emitir o cookie) */
export const UpdateMeBodySchema = z.object({ nickname: NicknameSchema });
export type UpdateMeBody = z.infer<typeof UpdateMeBodySchema>;

/** POST /auth/ticket: JWT curto para o Colyseus (client.auth.token) */
export const TicketResponseSchema = z.object({ token: z.string(), expiresInS: z.number() });
export type TicketResponse = z.infer<typeof TicketResponseSchema>;

/** PUT /me/avatar: guarda a aparência (o servidor confirma que cada opção existe e está desbloqueada) */
export const UpdateAvatarBodySchema = z.object({ avatar: AvatarConfigSchema });
export type UpdateAvatarBody = z.infer<typeof UpdateAvatarBodySchema>;
