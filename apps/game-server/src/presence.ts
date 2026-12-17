/**
 * Marca no Redis quem está em jogo e em que sala (presenceKeys.match), e avisa a api pelo canal de notificações,
 * para os amigos verem "Em jogo" e poderem ir ter à sala. Sem REDIS_URL não faz nada.
 */
import { MATCH_PRESENCE_TTL_S, presenceKeys } from "@maka/shared";
import { Redis } from "ioredis";
import { env } from "./config";

let redis: Redis | null | undefined;
function client(): Redis | null {
  if (redis !== undefined) return redis;
  const url = env().REDIS_URL;
  if (!url || env().NODE_ENV === "test") return (redis = null);
  // a fila guarda os comandos enquanto a ligação abre; sem Redis, cada comando desiste depressa
  redis = new Redis(url, { maxRetriesPerRequest: 1 });
  redis.on("error", () => {}); // sem Redis o jogo continua; só a presença dos amigos fica parada
  return redis;
}

const announce = (r: Redis, uid: string) => r.publish(presenceKeys.notify, JSON.stringify({ kind: "presence", playerId: uid }));

/** `marker`: o código da sala, ou "1" se a sala não tem código. */
export function markInMatch(uid: string, marker: string): void {
  const r = client();
  if (!r) return;
  void r
    .set(presenceKeys.match(uid), marker, "EX", MATCH_PRESENCE_TTL_S)
    .then(() => announce(r, uid))
    .catch(() => {});
}

/** Só apaga se ainda for esta sala (o jogador pode já ter entrado noutra). */
export function clearMatch(uid: string, marker: string): void {
  const r = client();
  if (!r) return;
  void r
    .get(presenceKeys.match(uid))
    .then(async (v) => {
      if (v !== marker) return;
      await r.del(presenceKeys.match(uid));
      await announce(r, uid);
    })
    .catch(() => {});
}

/** Memória usada do Redis a dividir pelo limite (maxmemory); null sem Redis ou sem limite. Para a fila de espera. */
export async function redisMemoryRatio(): Promise<number | null> {
  const r = client();
  if (!r) return null;
  const info = await r.info("memory");
  const used = Number(/used_memory:(\d+)/.exec(info)?.[1]);
  const max = Number(/maxmemory:(\d+)/.exec(info)?.[1]);
  return used > 0 && max > 0 ? used / max : null;
}
