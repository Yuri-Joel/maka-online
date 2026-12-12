import { buildApp } from "./app";
import { loadEnv } from "./env";
import { memoryPresence, redisPresence } from "./presence";
import { createPrisma, prismaFriendRepo, prismaPlayerRepo, prismaStatsRepo } from "./prisma";

const env = loadEnv();
const prisma = createPrisma(env.DATABASE_URL);
const presence = env.REDIS_URL ? redisPresence(env.REDIS_URL) : memoryPresence();
if (!env.REDIS_URL) console.warn("REDIS_URL vazio: presença dos amigos só neste processo (o game-server não a vê)");
const app = await buildApp({ env, players: prismaPlayerRepo(prisma), friends: prismaFriendRepo(prisma), presence, stats: prismaStatsRepo(prisma) });

const shutdown = async () => {
  await app.close();
  await prisma.$disconnect();
  await presence.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: env.PORT, host: env.HOST });
