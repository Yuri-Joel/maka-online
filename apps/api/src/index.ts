import { buildApp } from "./app";
import { loadEnv } from "./env";
import { createPrisma, prismaPlayerRepo } from "./prisma";

const env = loadEnv();
const prisma = createPrisma(env.DATABASE_URL);
const app = await buildApp({ env, players: prismaPlayerRepo(prisma) });

const shutdown = async () => {
  await app.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: env.PORT, host: env.HOST });
