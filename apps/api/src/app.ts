import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import {
  AUTH_COOKIE,
  GuestAuthBodySchema,
  UpdateAvatarBodySchema,
  UpdateMeBodySchema,
  encodeLook,
  lockedParts,
  levelFromXp,
  nicknameKey,
  nicknameProblem,
  type MeResponse,
  type NicknameCheckResponse,
  type TicketResponse,
} from "@maka/shared";
import { signPlayerToken, verifyPlayerToken } from "@maka/shared/server";
import { z } from "zod";
import type { Env } from "./env";
import { activeCrewClaim, registerCrews, type CrewRepo } from "./crews";
import { registerFriends, type FriendRepo } from "./friends";
import type { PresenceStore } from "./presence";
import { registerFeedback, type Mailer } from "./feedback";
import { registerRankings, type StatsRepo } from "./rankings";
import { registerRateLimit } from "./rateLimit";
import { NICKNAME_TAKEN, avatarOf, randomGuestNickname, toPublic, type PlayerRecord, type PlayerRepo } from "./players";

const TOKEN_MAX_AGE_S = 60 * 60 * 24 * 30; // 30 dias
const TICKET_MAX_AGE_S = 120;

export interface AppDeps {
  env: Pick<Env, "NODE_ENV" | "JWT_SECRET" | "WEB_ORIGIN" | "COOKIE_DOMAIN">;
  players: PlayerRepo;
  friends: FriendRepo;
  presence: PresenceStore;
  stats: StatsRepo;
  crews: CrewRepo;
  /** envia o email da avaliação (Resend); sem ele só fica no registo */
  mailer?: Mailer;
  logger?: boolean;
  /** relógio (os testes dos rankings da semana trocam-no) */
  now?: () => Date;
  /** limite de pedidos por IP (rateLimit.ts); desligado por omissão nos testes */
  rateLimit?: boolean;
}

export async function buildApp({ env, players, friends, presence, stats, crews, mailer, logger = true, now, rateLimit = env.NODE_ENV !== "test" }: AppDeps): Promise<FastifyInstance> {
  // trustProxy: só o 1.º salto (o Caddy à frente) (o IP do jogador é o último do X-Forwarded-For, o que o Caddy escreve);
  // os pedidos são pequenos (o maior é a aparência): 64 KB chega e corta abusos
  const app = Fastify({ logger, trustProxy: (_addr: string, hop: number) => hop < 1, bodyLimit: 64 * 1024 });
  if (rateLimit) registerRateLimit(app);

  await app.register(cookie);
  const allowed = env.WEB_ORIGIN.split(",").map((s) => s.trim());
  await app.register(cors, {
    // em dev aceita também a rede local (testar no telemóvel pelo IP do computador, porta 3000)
    origin: (origin, cb) => cb(null, !origin || allowed.includes(origin) || (env.NODE_ENV === "development" && isLanDevOrigin(origin))),
    credentials: true,
    // o @fastify/cors 11 só deixa GET/HEAD/POST por omissão: sem isto o browser bloqueia PATCH /me (mudar o nome),
    // PUT /me/avatar e /me/province e os DELETE dos amigos (o preflight falha e o pedido nem sai)
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  });

  // tempo real: o browser só manda sinais de vida (poucos bytes)
  await app.register(websocket, { options: { maxPayload: 4 * 1024 } });
  // WebSocket com o cookie: só a partir do site (outro site não abre o tempo real em nome do jogador)
  app.addHook("onRequest", async (req, reply) => {
    if (!req.url.startsWith("/ws")) return;
    const origin = req.headers.origin;
    if (origin && !allowed.includes(origin) && !(env.NODE_ENV === "development" && isLanDevOrigin(origin))) {
      return reply.code(403).send({ error: "forbidden_origin" });
    }
  });
  await registerFriends(app, { friends, presence, readClaims });
  await registerRankings(app, { stats, players, secret: env.JWT_SECRET, readClaims, now });
  await registerCrews(app, { crews, friends, presence, readClaims });
  await registerFeedback(app, { players, mailer, readClaims, now });

  app.get("/health", async () => ({ ok: true }));

  /** Entra como convidado: cria um Player e devolve o JWT num cookie httpOnly. */
  app.post("/auth/guest", async (req, reply) => {
    const body = GuestAuthBodySchema.safeParse(req.body ?? {});
    if (!body.success) {
      return reply.code(400).send({ error: "invalid_body", issues: z.flattenError(body.error) });
    }
    let player: PlayerRecord | typeof NICKNAME_TAKEN;
    if (body.data.nickname) {
      player = await players.createGuest(body.data.nickname, nicknameKey(body.data.nickname));
      if (player === NICKNAME_TAKEN) return reply.code(409).send({ error: "nickname_taken" });
    } else {
      // nome ao calhas: tenta outro se já existir
      do {
        const name = randomGuestNickname();
        player = await players.createGuest(name, nicknameKey(name));
      } while (player === NICKNAME_TAKEN);
    }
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
    const player = await players.updateNickname(claims.sub, body.data.nickname, nicknameKey(body.data.nickname));
    if (player === NICKNAME_TAKEN) return reply.code(409).send({ error: "nickname_taken" });
    if (!player) return reply.code(401).send({ error: "unauthorized" });
    await issueCookie(reply, player);
    const res: MeResponse = { player: toPublic(player) };
    return res;
  });

  /** O nome pode ser usado? (regras + se já é de outro jogador; o próprio pode manter o seu) */
  app.get("/nicknames/check", async (req) => {
    const name = String((req.query as { name?: unknown }).name ?? "");
    const problem = nicknameProblem(name);
    if (problem) return { ok: false, reason: problem } satisfies NicknameCheckResponse;
    const claims = await readClaims(req);
    const taken = await players.isNicknameTaken(nicknameKey(name), claims?.sub);
    return (taken ? { ok: false, reason: "taken" } : { ok: true }) satisfies NicknameCheckResponse;
  });

  /** Guarda a aparência. Cada opção tem de existir (schema) e estar desbloqueada no nível do jogador. */
  app.put("/me/avatar", async (req, reply) => {
    const claims = await readClaims(req);
    if (!claims) return reply.code(401).send({ error: "unauthorized" });
    const body = UpdateAvatarBodySchema.safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send({ error: "invalid_body", issues: z.flattenError(body.error) });
    }
    const current = await players.findById(claims.sub);
    if (!current) return reply.code(401).send({ error: "unauthorized" });
    const locked = lockedParts(body.data.avatar, levelFromXp(current.xp));
    if (locked.length) return reply.code(403).send({ error: "locked", parts: locked });
    const player = await players.setAvatar(claims.sub, body.data.avatar);
    if (!player) return reply.code(401).send({ error: "unauthorized" });
    const res: MeResponse = { player: toPublic(player) };
    return res;
  });

  /**
   * Bilhete de jogo: um JWT de curta duração (2 min) para o cliente Colyseus enviar como Bearer (client.auth.token).
   * Assim o JWT principal fica no cookie httpOnly e o game-server pode estar noutro domínio.
   */
  app.post("/auth/ticket", async (req, reply) => {
    const claims = await readClaims(req);
    const player = claims ? await players.findById(claims.sub) : null;
    if (!player) return reply.code(401).send({ error: "unauthorized" });
    // o nome e a aparência vêm da base de dados (o cookie pode ser antigo)
    const res: TicketResponse = {
      token: await signPlayerToken(
        {
          sub: player.id,
          nickname: player.nickname,
          guest: player.isGuest,
          look: encodeLook(avatarOf(player)),
          level: levelFromXp(player.xp),
          crew: await activeCrewClaim(crews, player.id),
        },
        env.JWT_SECRET,
        TICKET_MAX_AGE_S,
      ),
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
