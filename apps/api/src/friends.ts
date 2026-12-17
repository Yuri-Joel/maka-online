/**
 * Amigos (REST) e notificações em tempo real (WebSocket /ws).
 * As regras (relationOf, requestOutcome) estão em @maka/shared/friends.ts; aqui só se aplicam.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { WebSocket } from "@fastify/websocket";
import {
  ClientRealtimeSchema,
  FriendRequestBodySchema,
  INVITE_COOLDOWN_MS,
  InviteBodySchema,
  MAX_FRIENDS,
  PLAYER_SEARCH_LIMIT,
  PLAYER_SEARCH_MIN,
  levelFromXp,
  nicknameKey,
  relationOf,
  requestOutcome,
  visibleRelation,
  type FriendsResponse,
  type FriendshipRow,
  type FriendshipStatus,
  type Notification,
  type PlayerCard,
  type PlayerSearchResponse,
  type TokenClaims,
} from "@maka/shared";
import { z } from "zod";
import { avatarOf, type PlayerRecord } from "./players";
import type { BusMessage, PresenceStore } from "./presence";

export interface FriendRepo {
  /** linhas entre os dois, nos dois sentidos */
  between(a: string, b: string): Promise<FriendshipRow[]>;
  /** todas as linhas em que o jogador entra */
  of(playerId: string): Promise<FriendshipRow[]>;
  upsert(requesterId: string, addresseeId: string, status: FriendshipStatus): Promise<void>;
  remove(requesterId: string, addresseeId: string): Promise<void>;
  players(ids: readonly string[]): Promise<PlayerRecord[]>;
  /** nomes que contêm `key` (nicknameKey), sem o próprio */
  search(key: string, excludeId: string, limit: number): Promise<PlayerRecord[]>;
}

export interface FriendsDeps {
  friends: FriendRepo;
  presence: PresenceStore;
  readClaims: (req: FastifyRequest) => Promise<TokenClaims | null>;
}

export function card(p: PlayerRecord): PlayerCard {
  return { id: p.id, nickname: p.nickname, level: levelFromXp(p.xp), avatar: avatarOf(p) };
}

const other = (r: FriendshipRow, me: string) => (r.requesterId === me ? r.addresseeId : r.requesterId);
const IdParams = z.object({ id: z.string().min(1).max(64) });
/** ligações de tempo real por conta (separadores abertos) */
const MAX_SOCKETS_PER_PLAYER = 5;

export async function registerFriends(app: FastifyInstance, { friends, presence, readClaims }: FriendsDeps) {
  /** sockets abertos neste processo, por jogador */
  const sockets = new Map<string, Set<WebSocket>>();
  const lastInvite = new Map<string, number>();

  const sendLocal = (to: string, n: Notification) => {
    const set = sockets.get(to);
    if (!set) return;
    const raw = JSON.stringify(n);
    for (const ws of set) if (ws.readyState === ws.OPEN) ws.send(raw);
  };
  const notify = (to: string, n: Notification) => presence.publish({ kind: "deliver", to, payload: n });

  /** A presença de alguém mudou: avisar os amigos dele que têm o jogo aberto neste processo. */
  async function presenceChanged(playerId: string) {
    const rows = await friends.of(playerId);
    const friendIds = rows.filter((r) => r.status === "accepted").map((r) => other(r, playerId));
    const local = friendIds.filter((id) => sockets.has(id));
    if (!local.length) return;
    const p = (await presence.get([playerId])).get(playerId)!;
    for (const id of local) sendLocal(id, { type: "presence", playerId, status: p.status, ...(p.roomCode ? { roomCode: p.roomCode } : {}) });
  }

  presence.subscribe((m: BusMessage) => {
    if (m.kind === "deliver") sendLocal(m.to, m.payload as Notification);
    else void presenceChanged(m.playerId).catch((e) => app.log.warn(e, "presença"));
  });

  async function auth(req: FastifyRequest, reply: FastifyReply): Promise<string | null> {
    const claims = await readClaims(req);
    if (!claims) {
      void reply.code(401).send({ error: "unauthorized" });
      return null;
    }
    return claims.sub;
  }

  app.get("/players/search", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const q = nicknameKey(String((req.query as { q?: unknown }).q ?? "")).slice(0, 16);
    if (q.length < PLAYER_SEARCH_MIN) return { players: [] } satisfies PlayerSearchResponse;
    const found = await friends.search(q, me, PLAYER_SEARCH_LIMIT * 2);
    const rows = await friends.of(me);
    const players = found
      .map((p) => ({ ...card(p), relation: relationOf(rows, me, p.id) }))
      // quem me bloqueou não aparece (e não se diz porquê)
      .filter((p) => p.relation !== "blocked_by")
      .slice(0, PLAYER_SEARCH_LIMIT)
      .map((p) => ({ ...p, relation: visibleRelation(p.relation) }));
    return { players } satisfies PlayerSearchResponse;
  });

  app.get("/friends", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const rows = await friends.of(me);
    const ids = [...new Set(rows.map((r) => other(r, me)))];
    const byId = new Map((await friends.players(ids)).map((p) => [p.id, p]));
    const res: FriendsResponse = { friends: [], incoming: [], outgoing: [], blocked: [] };
    const friendIds: string[] = [];
    for (const id of ids) {
      const p = byId.get(id);
      if (!p) continue;
      const rel = relationOf(rows, me, id);
      if (rel === "friends") friendIds.push(id);
      else if (rel === "incoming") res.incoming.push(card(p));
      else if (rel === "outgoing") res.outgoing.push(card(p));
      else if (rel === "blocked") res.blocked.push(card(p));
    }
    const pres = await presence.get(friendIds);
    const rank = { in_match: 0, online: 1, offline: 2 } as const;
    res.friends = friendIds
      .map((id) => ({ ...card(byId.get(id)!), presence: pres.get(id) ?? { status: "offline" as const } }))
      .sort((a, b) => rank[a.presence.status] - rank[b.presence.status] || a.nickname.localeCompare(b.nickname));
    return res;
  });

  app.post("/friends/requests", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const body = FriendRequestBodySchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body" });
    const to = body.data.playerId;
    if (to === me) return reply.code(400).send({ error: "self" });
    const [target] = await friends.players([to]);
    if (!target) return reply.code(404).send({ error: "not_found" });
    const outcome = requestOutcome(relationOf(await friends.between(me, to), me, to));
    // bloqueado (de qualquer lado): a mesma resposta, para não revelar quem bloqueou
    if (outcome === "forbidden") return reply.code(403).send({ error: "forbidden" });
    if (outcome === "noop") return { relation: relationOf(await friends.between(me, to), me, to) === "friends" ? "friends" : "outgoing" };
    const myFriends = (await friends.of(me)).filter((r) => r.status === "accepted").length;
    if (myFriends >= MAX_FRIENDS) return reply.code(409).send({ error: "too_many_friends" });
    const [mine] = await friends.players([me]);
    if (outcome === "accept") {
      await friends.upsert(to, me, "accepted");
      await notify(to, { type: "friend_accepted", from: card(mine!) });
      return { relation: "friends" };
    }
    await friends.upsert(me, to, "pending");
    await notify(to, { type: "friend_request", from: card(mine!) });
    return { relation: "outgoing" };
  });

  app.post("/friends/requests/:id/accept", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const { id } = IdParams.parse(req.params);
    if (relationOf(await friends.between(me, id), me, id) !== "incoming") return reply.code(404).send({ error: "no_request" });
    await friends.upsert(id, me, "accepted");
    const [mine] = await friends.players([me]);
    await notify(id, { type: "friend_accepted", from: card(mine!) });
    return { relation: "friends" };
  });

  /** Recusar um pedido recebido ou cancelar um que fiz. */
  app.delete("/friends/requests/:id", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const { id } = IdParams.parse(req.params);
    const rel = relationOf(await friends.between(me, id), me, id);
    if (rel === "incoming") await friends.remove(id, me);
    else if (rel === "outgoing") await friends.remove(me, id);
    else return reply.code(404).send({ error: "no_request" });
    return reply.code(204).send();
  });

  app.delete("/friends/:id", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const { id } = IdParams.parse(req.params);
    if (relationOf(await friends.between(me, id), me, id) !== "friends") return reply.code(404).send({ error: "not_friends" });
    await friends.remove(me, id);
    await friends.remove(id, me);
    await notify(id, { type: "friend_removed", playerId: me });
    return reply.code(204).send();
  });

  /** Bloquear: desfaz a amizade e os pedidos, e impede novos pedidos dos dois lados. */
  app.post("/blocks/:id", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const { id } = IdParams.parse(req.params);
    if (id === me) return reply.code(400).send({ error: "self" });
    if (!(await friends.players([id])).length) return reply.code(404).send({ error: "not_found" });
    const was = relationOf(await friends.between(me, id), me, id);
    // a linha do outro só sai se não for um bloqueio dele
    const theirs = (await friends.between(me, id)).find((r) => r.requesterId === id);
    if (theirs && theirs.status !== "blocked") await friends.remove(id, me);
    await friends.upsert(me, id, "blocked");
    if (was === "friends") await notify(id, { type: "friend_removed", playerId: me });
    return reply.code(204).send();
  });

  app.delete("/blocks/:id", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const { id } = IdParams.parse(req.params);
    if (relationOf(await friends.between(me, id), me, id) !== "blocked") return reply.code(404).send({ error: "not_blocked" });
    await friends.remove(me, id);
    return reply.code(204).send();
  });

  /** Convidar um amigo para a minha sala (notificação; o link de partilha faz-se no browser). */
  app.post("/invites", async (req, reply) => {
    const me = await auth(req, reply);
    if (!me) return;
    const body = InviteBodySchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body" });
    const { playerId: to, roomCode, mapId } = body.data;
    if (relationOf(await friends.between(me, to), me, to) !== "friends") return reply.code(403).send({ error: "not_friends" });
    const key = `${me}:${to}`;
    const now = Date.now();
    if (now - (lastInvite.get(key) ?? 0) < INVITE_COOLDOWN_MS) return reply.code(429).send({ error: "too_soon" });
    lastInvite.set(key, now);
    const [mine] = await friends.players([me]);
    await notify(to, { type: "invite", from: card(mine!), roomCode, ...(mapId ? { mapId } : {}) });
    return reply.code(204).send();
  });

  /** Tempo real: o browser liga-se com o cookie; enquanto está ligado (e manda sinal de vida) conta como online. */
  app.get("/ws", { websocket: true }, async (socket: WebSocket, req: FastifyRequest) => {
    const claims = await readClaims(req);
    if (!claims) {
      socket.close(4001, "unauthorized");
      return;
    }
    const me = claims.sub;
    let set = sockets.get(me);
    const first = !set;
    if (!set) sockets.set(me, (set = new Set()));
    // poucos separadores por conta (cada ligação gasta memória); o mais antigo sai
    if (set.size >= MAX_SOCKETS_PER_PLAYER) {
      const oldest = set.values().next().value;
      if (oldest) {
        set.delete(oldest);
        oldest.close(4002, "too_many_tabs");
      }
    }
    set.add(socket);
    await presence.touchOnline(me);
    if (first) await presence.publish({ kind: "presence", playerId: me });

    let lastBeat = 0;
    socket.on("message", (raw: Buffer) => {
      let data: unknown;
      try {
        data = JSON.parse(String(raw));
      } catch {
        return;
      }
      // no máximo um sinal de vida a cada 5 s conta (o browser manda a cada 20 s; mais é abuso e gasta o Redis)
      const t = Date.now();
      if (t - lastBeat < 5_000) return;
      if (ClientRealtimeSchema.safeParse(data).success) {
        lastBeat = t;
        void presence.touchOnline(me);
      }
    });
    socket.on("close", () => {
      const s = sockets.get(me);
      s?.delete(socket);
      if (s && s.size === 0) {
        sockets.delete(me);
        void presence
          .clearOnline(me)
          .then(() => presence.publish({ kind: "presence", playerId: me }))
          .catch(() => {});
      }
    });
  });
}
