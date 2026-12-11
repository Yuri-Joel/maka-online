import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";
import type { PlayerRepo } from "./players";

export function createPrisma(databaseUrl: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
}

export function prismaPlayerRepo(prisma: PrismaClient): PlayerRepo {
  const select = { id: true, nickname: true, isGuest: true, createdAt: true } as const;
  return {
    createGuest: (nickname) => prisma.player.create({ data: { nickname, isGuest: true }, select }),
    findById: (id) => prisma.player.findUnique({ where: { id }, select }),
    updateNickname: async (id, nickname) => {
      const r = await prisma.player.updateMany({ where: { id }, data: { nickname } });
      return r.count ? prisma.player.findUnique({ where: { id }, select }) : null;
    },
  };
}
