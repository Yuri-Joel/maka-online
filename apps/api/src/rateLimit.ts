/**
 * Limite de pedidos por IP (em memória: a api é um só processo). Protege a base de dados e o email de quem tenta
 * criar milhares de contas, mudar o nome sem parar ou encher as avaliações.
 *
 * Os limites são largos de propósito: em Angola muita gente sai pela mesma IP da operadora (CGNAT), por isso uma
 * IP pode ser muitas pessoas. Acima do limite: 429 `too_many_requests` com Retry-After.
 * O IP vem do Caddy (X-Forwarded-For, que ele próprio escreve; trustProxy no app.ts).
 */
import type { FastifyInstance, FastifyRequest } from "fastify";

interface Rule {
  method: string;
  /** rota como o Fastify a regista (req.routeOptions.url), ou "*" para todas */
  route: string;
  max: number;
  windowMs: number;
}

const MIN = 60_000;
export const RATE_RULES: readonly Rule[] = [
  // todos os pedidos de uma IP (a página faz poucos; o tempo real vai pelo WebSocket)
  { method: "*", route: "*", max: 3000, windowMs: MIN },
  // criar contas de convidado (cada uma é uma linha na base de dados)
  { method: "POST", route: "/auth/guest", max: 60, windowMs: MIN },
  { method: "POST", route: "/auth/ticket", max: 300, windowMs: MIN },
  { method: "PATCH", route: "/me", max: 20, windowMs: MIN },
  { method: "PUT", route: "/me/avatar", max: 30, windowMs: MIN },
  { method: "GET", route: "/nicknames/check", max: 120, windowMs: MIN },
  { method: "GET", route: "/players/search", max: 120, windowMs: MIN },
  { method: "GET", route: "/crews/search", max: 120, windowMs: MIN },
  { method: "POST", route: "/crews", max: 10, windowMs: MIN },
  { method: "POST", route: "/friends/requests", max: 60, windowMs: MIN },
  // envia email
  { method: "POST", route: "/feedback", max: 10, windowMs: MIN },
];

/** nunca guardar mais do que isto (memória); acima, limpa as janelas acabadas */
const MAX_KEYS = 200_000;

export function registerRateLimit(app: FastifyInstance, rules: readonly Rule[] = RATE_RULES) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  let lastSweep = 0;

  function sweep(now: number) {
    if (now - lastSweep < MIN && hits.size < MAX_KEYS) return;
    lastSweep = now;
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }

  /** conta um pedido; devolve os segundos a esperar se passou o limite */
  function hit(key: string, rule: Rule, now: number): number {
    let h = hits.get(key);
    if (!h || h.resetAt <= now) {
      h = { count: 0, resetAt: now + rule.windowMs };
      hits.set(key, h);
    }
    h.count++;
    return h.count > rule.max ? Math.ceil((h.resetAt - now) / 1000) : 0;
  }

  app.addHook("onRequest", async (req: FastifyRequest, reply) => {
    if (req.url === "/health" || req.method === "OPTIONS") return;
    const now = Date.now();
    sweep(now);
    const route = req.routeOptions.url ?? "";
    for (const rule of rules) {
      if ((rule.method !== "*" && rule.method !== req.method) || (rule.route !== "*" && rule.route !== route)) continue;
      const wait = hit(`${rule.method} ${rule.route} ${req.ip}`, rule, now);
      if (wait > 0) {
        return reply.code(429).header("retry-after", String(wait)).send({ error: "too_many_requests" });
      }
    }
  });
}
