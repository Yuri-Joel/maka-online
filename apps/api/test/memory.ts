/** Versões em memória dos repositórios, para os testes da api. */
import { levelFromXp, type FriendshipRow } from "@maka/shared";
import type { FriendRepo } from "../src/friends";
import { CREW_TAKEN, type CrewRepo, type CrewRow } from "../src/crews";
import type { RankingFilter, StatsRepo } from "../src/rankings";
import { NICKNAME_TAKEN, type PlayerRecord, type PlayerRepo } from "../src/players";

export function memoryRepo(): PlayerRepo & { rows: Map<string, PlayerRecord & { key: string }> } {
  const rows = new Map<string, PlayerRecord & { key: string }>();
  let n = 0;
  const taken = (key: string, except?: string) => [...rows.values()].some((r) => r.key === key && r.id !== except);
  return {
    rows,
    async createGuest(nickname, key) {
      if (taken(key)) return NICKNAME_TAKEN;
      const p = {
        id: `p${++n}`,
        nickname,
        key,
        isGuest: true,
        xp: 0,
        kos: 0,
        wins: 0,
        province: null as string | null,
        createdAt: new Date(),
        avatar: null,
      };
      rows.set(p.id, p);
      return p;
    },
    async findById(id) {
      return rows.get(id) ?? null;
    },
    async updateNickname(id, nickname, key) {
      const p = rows.get(id);
      if (!p) return null;
      if (taken(key, id)) return NICKNAME_TAKEN;
      p.nickname = nickname;
      p.key = key;
      return p;
    },
    async isNicknameTaken(key, except) {
      return taken(key, except);
    },
    async setAvatar(id, avatar) {
      const p = rows.get(id);
      if (!p) return null;
      p.avatar = avatar;
      return p;
    },
    async setProvince(id, province) {
      const p = rows.get(id);
      if (!p) return null;
      p.province = province;
      return p;
    },
  };
}

export function memoryFriends(players: ReturnType<typeof memoryRepo>): FriendRepo {
  let rows: FriendshipRow[] = [];
  return {
    async between(a, b) {
      return rows.filter((r) => (r.requesterId === a && r.addresseeId === b) || (r.requesterId === b && r.addresseeId === a));
    },
    async of(id) {
      return rows.filter((r) => r.requesterId === id || r.addresseeId === id);
    },
    async upsert(requesterId, addresseeId, status) {
      const r = rows.find((x) => x.requesterId === requesterId && x.addresseeId === addresseeId);
      if (r) r.status = status;
      else rows.push({ requesterId, addresseeId, status });
    },
    async remove(requesterId, addresseeId) {
      rows = rows.filter((x) => !(x.requesterId === requesterId && x.addresseeId === addresseeId));
    },
    async players(ids) {
      return ids.map((id) => players.rows.get(id)).filter((p): p is NonNullable<typeof p> => !!p);
    },
    async search(key, excludeId, limit) {
      return [...players.rows.values()].filter((p) => p.key.includes(key) && p.id !== excludeId).slice(0, limit);
    },
  };
}

/** Estatísticas em memória: as mesmas regras do Prisma (partida repetida não conta, semana, província). */
export function memoryStats(players: ReturnType<typeof memoryRepo>, now: () => Date = () => new Date()): StatsRepo & {
  stats: Array<{ matchId: string; playerId: string; kos: number; xp: number; won: boolean; at: Date }>;
} {
  const stats: Array<{ matchId: string; playerId: string; kos: number; xp: number; won: boolean; at: Date }> = [];
  const totals = (f: RankingFilter) => {
    const out = new Map<string, number>();
    for (const p of players.rows.values()) {
      if (f.province && p.province !== f.province) continue;
      const v = f.since
        ? stats.filter((s) => s.playerId === p.id && s.at >= f.since!).reduce((n, s) => n + s[f.by], 0)
        : p[f.by];
      if (v > 0) out.set(p.id, v);
    }
    return out;
  };
  const entry = (id: string, value: number) => {
    const p = players.rows.get(id)!;
    return { playerId: id, nickname: p.nickname, level: levelFromXp(p.xp), province: p.province, value };
  };
  return {
    stats,
    async recordMatch(body) {
      let n = 0;
      for (const l of body.players) {
        const p = players.rows.get(l.uid);
        if (!p || stats.some((s) => s.matchId === body.matchId && s.playerId === l.uid)) continue;
        stats.push({ matchId: body.matchId, playerId: l.uid, kos: l.kos, xp: l.xp, won: l.won, at: now() });
        p.xp += l.xp;
        p.kos += l.kos;
        p.wins += l.won ? 1 : 0;
        n++;
      }
      return n;
    },
    async top(f, limit) {
      return [...totals(f)].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id, v]) => entry(id, v));
    },
    async rankOf(id, f) {
      const t = totals(f);
      const v = t.get(id);
      if (!v) return null;
      return { ...entry(id, v), rank: [...t.values()].filter((x) => x > v).length + 1 };
    },
  };
}

export function memoryCrews(players: ReturnType<typeof memoryRepo>): CrewRepo {
  const crews = new Map<string, { id: string; name: string; key: string; ownerId: string; createdAt: number }>();
  const members = new Map<string, Set<string>>();
  const active = new Map<string, string | null>();
  let n = 0;
  const row = (id: string): CrewRow | null => {
    const c = crews.get(id);
    if (!c) return null;
    return { id, name: c.name, ownerId: c.ownerId, ownerName: players.rows.get(c.ownerId)?.nickname ?? "?", members: members.get(id)?.size ?? 0 };
  };
  return {
    async create(ownerId, name, key) {
      if ([...crews.values()].some((c) => c.key === key)) return CREW_TAKEN;
      const id = `c${++n}`;
      crews.set(id, { id, name, key, ownerId, createdAt: n });
      members.set(id, new Set([ownerId]));
      return row(id)!;
    },
    async byId(id) {
      return row(id);
    },
    async ofPlayer(playerId) {
      return [...crews.values()]
        .filter((c) => members.get(c.id)?.has(playerId))
        .map((c) => row(c.id)!)
        .sort((a, b) => Number(b.ownerId === playerId) - Number(a.ownerId === playerId));
    },
    async search(key, limit) {
      return [...crews.values()].filter((c) => c.key.includes(key)).slice(0, limit).map((c) => row(c.id)!);
    },
    async members(crewId) {
      return [...(members.get(crewId) ?? [])].map((id) => ({ id, nickname: players.rows.get(id)?.nickname ?? "?" }));
    },
    async isMember(crewId, playerId) {
      return !!members.get(crewId)?.has(playerId);
    },
    async addMember(crewId, playerId) {
      members.get(crewId)?.add(playerId);
    },
    async removeMember(crewId, playerId) {
      members.get(crewId)?.delete(playerId);
      if (active.get(playerId) === crewId) active.set(playerId, null);
    },
    async remove(crewId) {
      crews.delete(crewId);
      members.delete(crewId);
      for (const [p, c] of active) if (c === crewId) active.set(p, null);
    },
    async activeOf(playerId) {
      return active.get(playerId) ?? null;
    },
    async setActive(playerId, crewId) {
      active.set(playerId, crewId);
    },
  };
}
