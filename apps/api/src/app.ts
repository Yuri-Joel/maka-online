import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import { AUTH_COOKIE, GuestAuthBodySchema, UpdateMeBodySchema, type MeResponse, type TicketResponse } from "@maka/shared";
import { signPlayerToken, verifyPlayerToken } from "@maka/shared/server";
import { z } from "zod";
import type { Env } from "./env";
import { randomGuestNickname, toPublic, type PlayerRecord, type PlayerRepo } from "./players";

const TOKEN_MAX_AGE_S = 60 * 60 * 24 * 30; // 30 dias
const TICKET_MAX_AGE_S = 120;

export interface AppDeps {
  env: Pick<Env, "NODE_ENV" | "JWT_SECRET" | "WEB_ORIGIN" | "COOKIE_DOMAIN">;
  players: PlayerRepo;
  logger?: boolean;
}

export async function buildApp({ env, players, logger = true }: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger, trustProxy: true });

  await app.register(cookie);
  const allowed = env.WEB_ORIGIN.split(",").map((s) => s.trim());
  await app.register(cors, {
    // em dev aceita também a rede local (testar no telemóvel pelo IP do computador, porta 3000)
    origin: (origin, cb) => cb(null, !origin || allowed.includes(origin) || (env.NODE_ENV === "development" && isLanDevOrigin(origin))),
    credentials: true,
  });

  app.get("/health", async () => ({ ok: true }));

  /** Entra como convidado: cria um Player e devolve o JWT num cookie httpOnly. */
  app.post("/auth/guest", async (req, reply) => {
    const body = GuestAuthBodySchema.safeParse(req.body ?? {});
    if (!body.success) {
      return reply.code(400).send({ error: "invalid_body", issues: z.flattenError(body.error) });
    }
    const player = await players.createGuest(body.data.nickname ?? randomGuestNickname());
    await issueCookie(reply, player);
    const res: MeResponse = { player: toPublic(player) };
    return reply.code(201).send(res);
  });

  app.get("/me", async (req, reply) => {
    const claims = await readClaims(req);
    const player = claims ? await players.findById(claims.sub) : null;
    if (!player) return reply.code(401).send({ error: "unauthorized" });
    const res: MeResponse = { player: toPublic(player) };
    return res;
  });

  /** Muda o nickname. O cookie é emitido de novo porque o nickname vai no JWT (o game-server lê-o daí). */
  app.patch("/me", async (req, reply) => {
    const claims = await readClaims(req);
    if (!claims) return reply.code(401).send({ error: "unauthorized" });
    const body = UpdateMeBodySchema.safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send({ error: "invalid_body", issues: z.flattenError(body.error) });
    }
    const player = await players.updateNickname(claims.sub, body.data.nickname);
    if (!player) return reply.code(401).send({ error: "unauthorized" });
    await issueCookie(reply, player);
    const res: MeResponse = { player: toPublic(player) };
    return res;
  });

  /**
   * Bilhete de jogo: um JWT de curta duração (2 min) para o cliente Colyseus enviar como Bearer (client.auth.token).
   * Assim o JWT principal fica no cookie httpOnly e o game-server pode estar noutro domínio.
   */
  app.post("/auth/ticket", async (req, reply) => {
    const claims = await readClaims(req);
    if (!claims) return reply.code(401).send({ error: "unauthorized" });
    const res: TicketResponse = {
      token: await signPlayerToken(claims, env.JWT_SECRET, TICKET_MAX_AGE_S),
      expiresInS: TICKET_MAX_AGE_S,
    };
    return res;
  });

  app.post("/auth/logout", async (_req, reply) => {
    reply.clearCookie(AUTH_COOKIE, { path: "/", domain: env.COOKIE_DOMAIN });
    return reply.code(204).send();
  });

  return app;

  async function readClaims(req: FastifyRequest) {
    const token = req.cookies[AUTH_COOKIE];
    return token ? verifyPlayerToken(token, env.JWT_SECRET) : null;
  }

  async function issueCookie(reply: FastifyReply, player: PlayerRecord) {
    const token = await signPlayerToken(
      { sub: player.id, nickname: player.nickname, guest: player.isGuest },
      env.JWT_SECRET,
      TOKEN_MAX_AGE_S,
    );
    reply.setCookie(AUTH_COOKIE, token, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      domain: env.COOKIE_DOMAIN,
      maxAge: TOKEN_MAX_AGE_S,
    });
  }
}

/** http://localhost:3000, http://127.0.0.1:3000 ou http://<IP privado>:3000 */
export function isLanDevOrigin(origin: string): boolean {
  const m = /^http:\/\/([^/:]+):3000$/.exec(origin);
  if (!m) return false;
  const host = m[1]!;
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    /^192\.168\.\d+\.\d+$/.test(host) ||
    /^10\.\d+\.\d+\.\d+$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host)
  );
}
