/**
 * Presença (online / em jogo) e entrega de notificações entre processos.
 * Com REDIS_URL: chaves com TTL (presenceKeys de @maka/shared) e pub/sub; o game-server escreve "em jogo" e avisa.
 * Sem Redis (testes, dev sem docker): tudo em memória, só neste processo.
 */
import { combinePresence, presenceKeys, PRESENCE_TTL_S, type Presence } from "@maka/shared";
import { Redis } from "ioredis";

/** Mensagem no canal: entregar `payload` aos sockets de `to`, ou avisar que a presença de `changed` mudou. */
export type BusMessage = { kind: "deliver"; to: string; payload: unknown } | { kind: "presence"; playerId: string };

export interface PresenceStore {
  /** marca online durante PRESENCE_TTL_S (renovado pelo sinal de vida do browser) */
  touchOnline(playerId: string): Promise<void>;
  clearOnline(playerId: string): Promise<void>;
  get(playerIds: readonly string[]): Promise<Map<string, Presence>>;
  publish(msg: BusMessage): Promise<void>;
  subscribe(handler: (msg: BusMessage) => void): void;
  close(): Promise<void>;
}

export function memoryPresence(): PresenceStore & { setMatch(id: string, roomCode: string | null): void } {
  const online = new Map<string, number>();
  const match = new Map<string, string>();
  const handlers: ((m: BusMessage) => void)[] = [];
  return {
    async touchOnline(id) {
      online.set(id, Date.now() + PRESENCE_TTL_S * 1000);
    },
    async clearOnline(id) {
      online.delete(id);
    },
    async get(ids) {
      const now = Date.now();
      return new Map(ids.map((id) => [id, combinePresence((online.get(id) ?? 0) > now, match.get(id))]));
    },
    async publish(msg) {
      for (const h of handlers) h(msg);
    },
    subscribe(h) {
      handlers.push(h);
    },
    setMatch(id, roomCode) {
      if (roomCode) match.set(id, roomCode);
      else match.delete(id);
    },
    async close() {},
  };
}

export function redisPresence(url: string): PresenceStore {
  const redis = new Redis(url, { lazyConnect: false, maxRetriesPerRequest: 2 });
  let sub: Redis | null = null;
  return {
    async touchOnline(id) {
      await redis.set(presenceKeys.online(id), "1", "EX", PRESENCE_TTL_S);
    },
    async clearOnline(id) {
      await redis.del(presenceKeys.online(id));
    },
    async get(ids) {
      if (!ids.length) return new Map();
      const keys = ids.flatMap((id) => [presenceKeys.online(id), presenceKeys.match(id)]);
      const vals = await redis.mget(...keys);
      return new Map(ids.map((id, i) => [id, combinePresence(!!vals[i * 2], vals[i * 2 + 1])]));
    },
    async publish(msg) {
      await redis.publish(presenceKeys.notify, JSON.stringify(msg));
    },
    subscribe(handler) {
      sub ??= redis.duplicate();
      void sub.subscribe(presenceKeys.notify);
      sub.on("message", (_ch, raw) => {
        try {
          handler(JSON.parse(raw) as BusMessage);
        } catch {
          /* mensagem estragada: ignora */
        }
      });
    },
    async close() {
      await sub?.quit();
      await redis.quit();
    },
  };
}
