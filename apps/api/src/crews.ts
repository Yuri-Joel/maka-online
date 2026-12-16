/**
 * Grupos (crews): criar, procurar, entrar, sair, apagar e escolher o activo.
 * As regras (limites, nome) estão em @maka/shared/crews.ts; aqui só se aplicam.
 *  - GET    /crews                 os meus grupos, o activo e os limites
 *  - GET    /crews/search?q=       procurar pelo nome
 *  - GET    /crews/:id             o grupo e os membros
 *  - POST   /crews {name}          criar (fico dono, membro e, se não tinha nenhum, activo)
 *  - POST   /crews/:id/join        entrar
 *  - POST   /crews/:id/leave       sair (o dono não sai: apaga)
 *  - DELETE /crews/:id             apagar (só o dono)
 *  - PUT    /me/crew {crewId}      por que grupo jogo (null = sozinho)
 *  - POST   /crews/:id/invite {playerId}  convidar um amigo para o grupo (aviso em tempo real "crew_invite")
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  CREW_MAX_JOINED,
  CREW_MAX_OWNED,
  CREW_SEARCH_LIMIT,
  CREW_SEARCH_MIN,
  CREW_INVITE_COOLDOWN_MS,
  CreateCrewBodySchema,
  CrewInviteBodySchema,
  relationOf,
  SetActiveCrewBodySchema,
  canCreateCrew,
  canJoinCrew,
  crewKey,
  type CrewCard,
  type CrewClaim,
  type CrewDetailResponse,
  type CrewSearchResponse,
  type MyCrewsResponse,
  type TokenClaims,
} from "@maka/shared";
import { z } from "zod";
import { card as playerCard, type FriendRepo } from "./friends";
import type { PresenceStore } from "./presence";

export interface CrewRow {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  members: number;
}

export const CREW_TAKEN = "taken" as const;

export interface CrewRepo {
  /** cria o grupo com o dono já lá dentro; "taken" se o nome já existe */
  create(ownerId: string, name: string, key: string): Promise<CrewRow | typeof CREW_TAKEN>;
  byId(id: string): Promise<CrewRow | null>;
  /** grupos em que o jogador está (os dele primeiro) */
  ofPlayer(playerId: string): Promise<CrewRow[]>;
  search(key: string, limit: number): Promise<CrewRow[]>;
  members(crewId: string): Promise<Array<{ id: string; nickname: string }>>;
  isMember(crewId: string, playerId: string): Promise<boolean>;
  addMember(crewId: string, playerId: string): Promise<void>;
  /** tira o membro; se era o grupo activo dele, deixa-o sem grupo */
  removeMember(crewId: string, playerId: string): Promise<void>;
  /** apaga o grupo (quem o tinha activo fica sem grupo) */
  remove(crewId: string): Promise<void>;
  activeOf(playerId: string): Promise<string | null>;
  setActive(playerId: string, crewId: string | null): Promise<void>;
}

export interface CrewsDeps {
  crews: CrewRepo;
  /** para os convites: só a amigos, e o aviso vai pelo mesmo canal dos outros */
  friends: FriendRepo;
  presence: PresenceStore;
  readClaims: (req: FastifyRequest) => Promise<TokenClaims | null>;
}

const IdParams = z.object({ id: z.string().min(1).max(64) });

function card(c: CrewRow, me: string, mine: Set<string>): CrewCard {
  return {
    id: c.id,
    name: c.name,
    ownerId: c.ownerId,
    ownerName: c.ownerName,
    members: c.members,
    role: c.ownerId === me ? "owner" : mine.has(c.id) ? "member" : "none",
  };
}

/** O grupo activo de um jogador, para o bilhete de jogo (só se ainda for membro). */
export async function activeCrewClaim(crews: CrewRepo, playerId: string): Promise<CrewClaim | undefined> {
  const id = await crews.activeOf(playerId);
  if (!id) return undefined;
  const c = await crews.byId(id);
  if (!c || !(await crews.isMember(id, playerId))) return undefined;
  return { id: c.id, name: c.name };
}

export async function registerCrews(app: FastifyInstance, { crews, friends, presence, readClaims }: CrewsDeps) {
  const lastInvite = new Map<string, number>();
  async function auth(req: FastifyRequest, reply: FastifyReply): Promise<string | null> {
    const claims = await readClaims(req);
    if (!claims) {
      void reply.code(401).send({ error: "unauthorized" });
      return null;
    }
    return claims.sub;
  }

  async function myCrews(me: string): Promise<MyCrewsResponse> {
    const rows = await crews.ofPlayer(me);
    const mine = new Set(rows.map((r) => r.id));
    const active = await crews.activeOf(me);
    return {
      crews: rows.map((r) => card(r, me, mine)),
      activeCrewId: active && mine.has(active) ? active : null,
      owned: rows.filter((r) => r.ownerId === me).length,
      joined: rows.length,
      maxOwned: CREW_MAX_OWNED,
      maxJoined: CREW_MAX_JOINED,
    };
  }

  app.get("/crews", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    return myCrews(me);
  });

  app.get("/crews/search", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const q = String((req.query as { q?: unknown }).q ?? "");
    const key = crewKey(q);
    if (key.length < CREW_SEARCH_MIN) return { crews: [] } satisfies CrewSearchResponse;
    const mine = new Set((await crews.ofPlayer(me)).map((r) => r.id));
    const rows = await crews.search(key, CREW_SEARCH_LIMIT);
    return { crews: rows.map((r) => card(r, me, mine)) } satisfies CrewSearchResponse;
  });

  app.get("/crews/:id", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const params = IdParams.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "invalid_params" });
    const c = await crews.byId(params.data.id);
    if (!c) return reply.code(404).send({ error: "not_found" });
    const mine = new Set((await crews.ofPlayer(me)).map((r) => r.id));
    const members = await crews.members(c.id);
    return {
      crew: card(c, me, mine),
      members: members.map((m) => ({ id: m.id, nickname: m.nickname, owner: m.id === c.ownerId })),
    } satisfies CrewDetailResponse;
  });

  app.post("/crews", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const body = CreateCrewBodySchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_name", issues: z.flattenError(body.error) });
    const rows = await crews.ofPlayer(me);
    const limit = canCreateCrew(rows.filter((r) => r.ownerId === me).length, rows.length);
    if (limit) return reply.code(403).send({ error: limit });
    const created = await crews.create(me, body.data.name, crewKey(body.data.name));
    if (created === CREW_TAKEN) return reply.code(409).send({ error: "taken" });
    // o primeiro grupo passa logo a ser o activo
    if (!(await crews.activeOf(me))) await crews.setActive(me, created.id);
    return reply.code(201).send(await myCrews(me));
  });

  app.post("/crews/:id/join", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const params = IdParams.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "invalid_params" });
    const c = await crews.byId(params.data.id);
    if (!c) return reply.code(404).send({ error: "not_found" });
    if (!(await crews.isMember(c.id, me))) {
      const limit = canJoinCrew((await crews.ofPlayer(me)).length, c.members);
      if (limit) return reply.code(403).send({ error: limit });
      await crews.addMember(c.id, me);
      if (!(await crews.activeOf(me))) await crews.setActive(me, c.id);
    }
    return myCrews(me);
  });

  app.post("/crews/:id/leave", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const params = IdParams.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "invalid_params" });
    const c = await crews.byId(params.data.id);
    if (!c) return reply.code(404).send({ error: "not_found" });
    if (c.ownerId === me) return reply.code(409).send({ error: "owner_cannot_leave" });
    await crews.removeMember(c.id, me);
    return myCrews(me);
  });

  app.delete("/crews/:id", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const params = IdParams.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "invalid_params" });
    const c = await crews.byId(params.data.id);
    if (!c) return reply.code(404).send({ error: "not_found" });
    if (c.ownerId !== me) return reply.code(403).send({ error: "not_owner" });
    await crews.remove(c.id);
    return myCrews(me);
  });

  app.post("/crews/:id/invite", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const params = IdParams.safeParse(req.params);
    const body = CrewInviteBodySchema.safeParse(req.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: "invalid_body" });
    const to = body.data.playerId;
    const c = await crews.byId(params.data.id);
    if (!c) return reply.code(404).send({ error: "not_found" });
    if (!(await crews.isMember(c.id, me))) return reply.code(403).send({ error: "not_member" });
    if (relationOf(await friends.between(me, to), me, to) !== "friends") return reply.code(403).send({ error: "not_friends" });
    if (await crews.isMember(c.id, to)) return reply.code(409).send({ error: "already_member" });
    const key = `${me}:${to}:${c.id}`;
    const now = Date.now();
    if (now - (lastInvite.get(key) ?? 0) < CREW_INVITE_COOLDOWN_MS) return reply.code(429).send({ error: "too_soon" });
    lastInvite.set(key, now);
    const [mine] = await friends.players([me]);
    await presence.publish({
      kind: "deliver",
      to,
      payload: { type: "crew_invite", from: playerCard(mine!), crewId: c.id, crewName: c.name },
    });
    return reply.code(204).send();
  });

  app.put("/me/crew", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const body = SetActiveCrewBodySchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body" });
    const { crewId } = body.data;
    if (crewId && !(await crews.isMember(crewId, me))) return reply.code(403).send({ error: "not_member" });
    await crews.setActive(me, crewId);
    return myCrews(me);
  });
}
