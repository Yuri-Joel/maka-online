/**
 * XP, KOs e rankings.
 * - POST /internal/match-results: o game-server envia o resultado da partida (token de serviço). Cada jogador soma
 *   o XP, os KOs e a vitória; a mesma partida (matchId) não conta duas vezes.
 * - GET /rankings?period=week|all&by=kos|xp&province=: os 50 primeiros e o meu lugar.
 * - PUT /me/province { province }: a província do jogador (para o filtro).
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  MatchResultsBodySchema,
  RANKING_LIMIT,
  RankingQuerySchema,
  UpdateProvinceBodySchema,
  weekStart,
  type MatchResultsBody,
  type MeResponse,
  type RankingEntry,
  type RankingQuery,
  type RankingResponse,
  type TokenClaims,
} from "@maka/shared";
import { verifyServiceToken } from "@maka/shared/server";
import { z } from "zod";
import { toPublic, type PlayerRepo } from "./players";

export interface RankingFilter {
  by: RankingQuery["by"];
  province?: string;
  /** só partidas a partir daqui (ranking da semana); sem ele, os totais de sempre */
  since?: Date;
}

export interface StatsRepo {
  /** Grava a partida. Devolve quantos jogadores contaram (0 se a partida já tinha sido gravada). */
  recordMatch(body: MatchResultsBody): Promise<number>;
  /** Os primeiros, por ordem (só quem tem mais de 0). */
  top(f: RankingFilter, limit: number): Promise<Omit<RankingEntry, "rank">[]>;
  /** O meu valor e lugar, ou null se não pontuei. */
  rankOf(playerId: string, f: RankingFilter): Promise<RankingEntry | null>;
}

interface Deps {
  stats: StatsRepo;
  players: PlayerRepo;
  secret: string;
  readClaims: (req: FastifyRequest) => Promise<TokenClaims | null>;
  now?: () => Date;
}

export async function registerRankings(app: FastifyInstance, { stats, players, secret, readClaims, now = () => new Date() }: Deps) {
  app.post("/internal/match-results", async (req, reply) => {
    const auth = req.headers.authorization;
    const service = auth?.startsWith("Bearer ") ? await verifyServiceToken(auth.slice(7), secret) : null;
    if (!service) return reply.code(401).send({ error: "unauthorized" });
    const body = MatchResultsBodySchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body", issues: z.flattenError(body.error) });
    const counted = await stats.recordMatch(body.data);
    return { ok: true, counted };
  });

  app.get("/rankings", async (req, reply) => {
    const q = RankingQuerySchema.safeParse(req.query ?? {});
    if (!q.success) return reply.code(400).send({ error: "invalid_query", issues: z.flattenError(q.error) });
    const since = q.data.period === "week" ? weekStart(now()) : undefined;
    const f: RankingFilter = { by: q.data.by, province: q.data.province, since };
    const rows = await stats.top(f, RANKING_LIMIT);
    // empates: o mesmo valor tem o mesmo lugar (1, 2, 2, 4…)
    const entries: RankingEntry[] = [];
    rows.forEach((r, i) => {
      const prev = entries[i - 1];
      entries.push({ ...r, rank: prev && prev.value === r.value ? prev.rank : i + 1 });
    });
    const claims = await readClaims(req);
    const res: RankingResponse = {
      period: q.data.period,
      by: q.data.by,
      province: q.data.province ?? null,
      since: since?.toISOString() ?? null,
      entries,
      me: claims ? await stats.rankOf(claims.sub, f) : null,
    };
    return res;
  });

  app.put("/me/province", async (req, reply) => {
    const claims = await readClaims(req);
    if (!claims) return reply.code(401).send({ error: "unauthorized" });
    const body = UpdateProvinceBodySchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body", issues: z.flattenError(body.error) });
    const player = await players.setProvince(claims.sub, body.data.province);
    if (!player) return reply.code(401).send({ error: "unauthorized" });
    const res: MeResponse = { player: toPublic(player) };
    return res;
  });
}
