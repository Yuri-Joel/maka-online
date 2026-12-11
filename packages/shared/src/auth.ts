import { z } from "zod";
import { NicknameSchema } from "./messages";

/** Cookie httpOnly com o JWT, definido pela api e lido pelo game-server. */
export const AUTH_COOKIE = "maka_token";
export const JWT_ISSUER = "maka-api";
export const JWT_AUDIENCE = "maka";

export const TokenClaimsSchema = z.object({
  sub: z.string().min(1), // Player.id
  nickname: z.string(),
  guest: z.boolean(),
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
