import {
  MeResponseSchema,
  TicketResponseSchema,
  type PublicPlayer,
} from "@maka/shared";

import { apiUrl } from "@/lib/serverUrls";

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${apiUrl()}${path}`, {
    ...init,
    credentials: "include", // cookie httpOnly maka_token
    headers: init.body ? { "content-type": "application/json", ...init.headers } : init.headers,
  });
}

/**
 * Garante que há uma sessão de convidado com este nickname:
 * GET /me → se 401, POST /auth/guest; se o nickname mudou, PATCH /me.
 */
export async function ensureGuest(nickname: string): Promise<PublicPlayer> {
  const me = await call("/me");
  if (me.ok) {
    const { player } = MeResponseSchema.parse(await me.json());
    if (!nickname || player.nickname === nickname) return player;
    const upd = await call("/me", { method: "PATCH", body: JSON.stringify({ nickname }) });
    if (upd.ok) return MeResponseSchema.parse(await upd.json()).player;
    return player; // nickname rejeitado: continua com o antigo
  }
  const res = await call("/auth/guest", {
    method: "POST",
    body: JSON.stringify(nickname ? { nickname } : {}),
  });
  if (!res.ok) throw new Error(`auth/guest falhou (${res.status})`);
  return MeResponseSchema.parse(await res.json()).player;
}

/** JWT curto para o Colyseus (client.auth.token). */
export async function getGameTicket(): Promise<string> {
  const res = await call("/auth/ticket", { method: "POST" });
  if (!res.ok) throw new Error(`auth/ticket falhou (${res.status})`);
  return TicketResponseSchema.parse(await res.json()).token;
}
