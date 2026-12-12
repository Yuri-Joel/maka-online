/**
 * Envia o resultado da partida à api (XP, KOs, vitórias, rankings): POST /internal/match-results,
 * com um token de serviço assinado com o JWT_SECRET. Se a api não responder, tenta mais duas vezes;
 * a api ignora a mesma partida repetida (matchId), por isso repetir não conta a dobrar.
 */
import type { MatchResultsBody } from "@maka/shared";
import { signServiceToken } from "@maka/shared/server";
import { env } from "./config";

const RETRY_MS = [2000, 10000];

export async function postMatchResults(body: MatchResultsBody): Promise<void> {
  const { API_URL, JWT_SECRET, NODE_ENV } = env();
  if (!API_URL || NODE_ENV === "test" || body.players.length === 0) return;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`${API_URL}/internal/match-results`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${await signServiceToken("game-server", JWT_SECRET)}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) return;
      // 4xx: o pedido está errado, repetir não ajuda
      if (res.status < 500) {
        console.warn(`[resultados] a api recusou ${body.matchId}: ${res.status} ${await res.text()}`);
        return;
      }
    } catch (e) {
      if (attempt >= RETRY_MS.length) console.warn(`[resultados] não consegui enviar ${body.matchId}:`, e);
    }
    if (attempt >= RETRY_MS.length) return;
    await new Promise((r) => setTimeout(r, RETRY_MS[attempt]));
  }
}
