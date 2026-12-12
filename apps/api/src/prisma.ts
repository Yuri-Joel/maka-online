import { PrismaPg } from "@prisma/adapter-pg";
import { AvatarConfigSchema, levelFromXp } from "@maka/shared";
import { PrismaClient } from "./generated/prisma/client";
import type { FriendRepo } from "./friends";
import type { RankingFilter, StatsRepo } from "./rankings";
import { NICKNAME_TAKEN, type PlayerRecord, type PlayerRepo } from "./players";

export function createPrisma(databaseUrl: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
}

const select = {
  id: true,
  nickname: true,
  isGuest: true,
  xp: true,
  kos: true,
  wins: true,
  province: true,
  createdAt: true,
  avatar: { select: { body: true, skin: true, shirt: true, pants: true, hat: true, footwear: true, accent: true } },
} as const;

type Row = {
  id: string;
  nickname: string;
  isGuest: boolean;
  xp: number;
  kos: number;
  wins: number;
  province: string | null;
  createdAt: Date;
  avatar: Record<string, string> | null;
};

function toRecord(r: Row | null): PlayerRecord | null {
  if (!r) return null;
  // uma opção que entretanto deixou de existir volta à aparência por omissão
  const avatar = r.avatar ? AvatarConfigSchema.safeParse(r.avatar) : null;
  return { ...r, avatar: avatar?.success ? avatar.data : null };
}

/** P2002 = violação de unicidade (o nome foi apanhado por outro entre a verificação e a escrita). */
function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
}

export function prismaPlayerRepo(prisma: PrismaClient): PlayerRepo {
  const find = async (id: string) => toRecord(await prisma.player.findUnique({ where: { id }, select }));
  return {
    createGuest: async (nickname, key) => {
      try {
        return toRecord(await prisma.player.create({ data: { nickname, nicknameKey: key, isGuest: true }, select }))!;
      } catch (e) {
        if (isUniqueViolation(e)) return NICKNAME_TAKEN;
        throw e;
      }
    },
    findById: find,
    updateNickname: async (id, nickname, key) => {
      try {
        const r = await prisma.player.updateMany({ where: { id }, data: { nickname, nicknameKey: key } });
        return r.count ? find(id) : null;
      } catch (e) {
        if (isUniqueViolation(e)) return NICKNAME_TAKEN;
        throw e;
      }
    },
    isNicknameTaken: async (key, exceptId) =>
      (await prisma.player.count({ where: { nicknameKey: key, ...(exceptId ? { NOT: { id: exceptId } } : {}) } })) > 0,
    setAvatar: async (id, avatar) => {
      if (!(await prisma.player.count({ where: { id } }))) return null;
      await prisma.avatarConfig.upsert({ where: { playerId: id }, create: { playerId: id, ...avatar }, update: avatar });
      return find(id);
    },
    setProvince: async (id, province) => {
      const r = await prisma.player.updateMany({ where: { id }, data: { province } });
      return r.count ? find(id) : null;
    },
  };
}

export function prismaFriendRepo(prisma: PrismaClient): FriendRepo {
  const rowSelect = { requesterId: true, addresseeId: true, status: true } as const;
  return {
    between: (a, b) =>
      prisma.friendship.findMany({
        where: { OR: [{ requesterId: a, addresseeId: b }, { requesterId: b, addresseeId: a }] },
        select: rowSelect,
      }),
    of: (id) => prisma.friendship.findMany({ where: { OR: [{ requesterId: id }, { addresseeId: id }] }, select: rowSelect }),
    upsert: async (requesterId, addresseeId, status) => {
      await prisma.friendship.upsert({
        where: { requesterId_addresseeId: { requesterId, addresseeId } },
        create: { requesterId, addresseeId, status },
        update: { status },
      });
    },
    remove: async (requesterId, addresseeId) => {
      await prisma.friendship.deleteMany({ where: { requesterId, addresseeId } });
    },
    players: async (ids) =>
      ids.length ? (await prisma.player.findMany({ where: { id: { in: [...ids] } }, select })).map((r) => toRecord(r)!) : [],
    search: async (key, excludeId, limit) =>
      (
        await prisma.player.findMany({
          where: { nicknameKey: { contains: key }, NOT: { id: excludeId } },
          orderBy: { nicknameKey: "asc" },
          take: limit,
          select,
        })
      ).map((r) => toRecord(r)!),
  };
}

/** HAVING soma(kos ou xp) > n (o Prisma não aceita aqui uma chave calculada) */
const sumAbove = (by: RankingFilter["by"], n: number) =>
  by === "kos" ? { kos: { _sum: { gt: n } } } : { xp: { _sum: { gt: n } } };

export function prismaStatsRepo(prisma: PrismaClient): StatsRepo {
  const card = { id: true, nickname: true, xp: true, province: true } as const;
  const entry = (p: { id: string; nickname: string; xp: number; province: string | null }, value: number) => ({
    playerId: p.id,
    nickname: p.nickname,
    level: levelFromXp(p.xp),
    province: p.province,
    value,
  });
  /** filtro de MatchStat: desde quando e de que província */
  const statWhere = (f: RankingFilter) => ({
    createdAt: { gte: f.since },
    ...(f.province ? { player: { province: f.province } } : {}),
  });

  return {
    recordMatch: async (body) => {
      // só contas que existem (um convidado apagado entretanto fica de fora)
      const known = new Set(
        (await prisma.player.findMany({ where: { id: { in: body.players.map((p) => p.uid) } }, select: { id: true } })).map((p) => p.id),
      );
      let counted = 0;
      for (const p of body.players) {
        if (!known.has(p.uid)) continue;
        try {
          await prisma.$transaction([
            prisma.matchStat.create({ data: { matchId: body.matchId, playerId: p.uid, mode: body.mode, kos: p.kos, xp: p.xp, won: p.won } }),
            prisma.player.update({
              where: { id: p.uid },
              data: { xp: { increment: p.xp }, kos: { increment: p.kos }, wins: { increment: p.won ? 1 : 0 } },
            }),
          ]);
          counted++;
        } catch (e) {
          // já gravada (a mesma partida enviada outra vez): não conta a dobrar
          if (!isUniqueViolation(e)) throw e;
        }
      }
      return counted;
    },

    top: async (f, limit) => {
      if (!f.since) {
        const rows = await prisma.player.findMany({
          where: { [f.by]: { gt: 0 }, ...(f.province ? { province: f.province } : {}) },
          orderBy: [{ [f.by]: "desc" }, { createdAt: "asc" }],
          take: limit,
          select: { ...card, kos: true },
        });
        return rows.map((p) => entry(p, p[f.by]));
      }
      const groups = await prisma.matchStat.groupBy({
        by: ["playerId"],
        where: statWhere(f),
        _sum: { kos: true, xp: true },
        having: sumAbove(f.by, 0),
        orderBy: f.by === "kos" ? { _sum: { kos: "desc" } } : { _sum: { xp: "desc" } },
        take: limit,
      });
      const players = new Map(
        (await prisma.player.findMany({ where: { id: { in: groups.map((g) => g.playerId) } }, select: card })).map((p) => [p.id, p]),
      );
      return groups.flatMap((g) => {
        const p = players.get(g.playerId);
        return p ? [entry(p, g._sum[f.by] ?? 0)] : [];
      });
    },

    rankOf: async (playerId, f) => {
      const p = await prisma.player.findUnique({ where: { id: playerId }, select: { ...card, kos: true } });
      if (!p || (f.province && p.province !== f.province)) return null;
      if (!f.since) {
        const value = p[f.by];
        if (value <= 0) return null;
        const above = await prisma.player.count({ where: { [f.by]: { gt: value }, ...(f.province ? { province: f.province } : {}) } });
        return { ...entry(p, value), rank: above + 1 };
      }
      const mine = await prisma.matchStat.aggregate({ where: { ...statWhere(f), playerId }, _sum: { kos: true, xp: true } });
      const value = mine._sum[f.by] ?? 0;
      if (value <= 0) return null;
      const above = await prisma.matchStat.groupBy({
        by: ["playerId"],
        where: statWhere(f),
        _sum: { kos: true, xp: true },
        having: sumAbove(f.by, value),
      });
      return { ...entry(p, value), rank: above.length + 1 };
    },
  };
}
