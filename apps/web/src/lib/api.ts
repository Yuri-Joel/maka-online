import {
  FriendsResponseSchema,
  PlayerSearchResponseSchema,
  type FriendsResponse,
  type PlayerSearchResponse,
  MeResponseSchema,
  NicknameCheckResponseSchema,
  TicketResponseSchema,
  type AvatarConfig,
  type NicknameCheckResponse,
  type PublicPlayer,
  RankingResponseSchema,
  type ProvinceId,
  type RankingQuery,
  type RankingResponse,
  type MapId,
  CrewDetailResponseSchema,
  CrewSearchResponseSchema,
  MyCrewsResponseSchema,
  type CrewCard,
  type CrewDetailResponse,
  type FeedbackBody,
  type MyCrewsResponse,
} from "@maka/shared";

import { reconnectRealtime } from "@/lib/realtime";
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
  reconnectRealtime();
  return MeResponseSchema.parse(await res.json()).player;
}

/** JWT curto para o Colyseus (client.auth.token). */
export async function getGameTicket(): Promise<string> {
  const res = await call("/auth/ticket", { method: "POST" });
  if (!res.ok) throw new Error(`auth/ticket falhou (${res.status})`);
  return TicketResponseSchema.parse(await res.json()).token;
}

/** O jogador da sessão, ou null se ainda não há sessão. */
export async function getMe(): Promise<PublicPlayer | null> {
  const res = await call("/me");
  if (!res.ok) return null;
  return MeResponseSchema.parse(await res.json()).player;
}

/** O nome pode ser usado? (regras e se já é de outro jogador) */
export async function checkNickname(name: string): Promise<NicknameCheckResponse> {
  const res = await call(`/nicknames/check?name=${encodeURIComponent(name)}`);
  if (!res.ok) throw new Error(`nicknames/check falhou (${res.status})`);
  return NicknameCheckResponseSchema.parse(await res.json());
}

/**
 * Muda o nome (cria a sessão de convidado se ainda não houver).
 * Devolve "taken" se já for de outro jogador e "invalid" se a api o recusar.
 */
export async function saveNickname(nickname: string): Promise<PublicPlayer | "taken" | "invalid"> {
  const me = await call("/me");
  const res = me.ok
    ? await call("/me", { method: "PATCH", body: JSON.stringify({ nickname }) })
    : await call("/auth/guest", { method: "POST", body: JSON.stringify({ nickname }) });
  if (res.status === 409) return "taken";
  if (res.status === 400) return "invalid";
  if (!res.ok) throw new Error(`guardar o nome falhou (${res.status})`);
  if (!me.ok) reconnectRealtime();
  return MeResponseSchema.parse(await res.json()).player;
}

/** Guarda a aparência. "locked" se alguma peça ainda não está desbloqueada no nível do jogador. */
export async function saveAvatar(avatar: AvatarConfig): Promise<PublicPlayer | "locked"> {
  const res = await call("/me/avatar", { method: "PUT", body: JSON.stringify({ avatar }) });
  if (res.status === 403) return "locked";
  if (!res.ok) throw new Error(`guardar a aparência falhou (${res.status})`);
  return MeResponseSchema.parse(await res.json()).player;
}

export async function saveProvince(province: ProvinceId | null): Promise<PublicPlayer> {
  const res = await call("/me/province", { method: "PUT", body: JSON.stringify({ province }) });
  if (!res.ok) throw new Error(`guardar a província falhou (${res.status})`);
  return MeResponseSchema.parse(await res.json()).player;
}

// ---------------------------------------------------------------- rankings

export async function getRankings(q: RankingQuery): Promise<RankingResponse> {
  const qs = new URLSearchParams({ period: q.period, by: q.by, ...(q.province ? { province: q.province } : {}) });
  const res = await call(`/rankings?${qs}`);
  if (!res.ok) throw new Error(`rankings falhou (${res.status})`);
  return RankingResponseSchema.parse(await res.json());
}

// ---------------------------------------------------------------- amigos

export async function getFriends(): Promise<FriendsResponse> {
  const res = await call("/friends");
  if (!res.ok) throw new Error(`friends falhou (${res.status})`);
  return FriendsResponseSchema.parse(await res.json());
}

export async function searchPlayers(q: string): Promise<PlayerSearchResponse["players"]> {
  const res = await call(`/players/search?q=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error(`players/search falhou (${res.status})`);
  return PlayerSearchResponseSchema.parse(await res.json()).players;
}

export type FriendActionResult = "ok" | "forbidden" | "not_found" | "too_soon" | "error";

async function action(path: string, method: "POST" | "DELETE", body?: object): Promise<FriendActionResult> {
  const res = await call(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (res.ok) return "ok";
  if (res.status === 403) return "forbidden";
  if (res.status === 404) return "not_found";
  if (res.status === 429) return "too_soon";
  return "error";
}

export const friendActions = {
  request: (playerId: string) => action("/friends/requests", "POST", { playerId }),
  accept: (playerId: string) => action(`/friends/requests/${encodeURIComponent(playerId)}/accept`, "POST"),
  /** recusar um pedido recebido ou cancelar um que fiz */
  dismiss: (playerId: string) => action(`/friends/requests/${encodeURIComponent(playerId)}`, "DELETE"),
  remove: (playerId: string) => action(`/friends/${encodeURIComponent(playerId)}`, "DELETE"),
  block: (playerId: string) => action(`/blocks/${encodeURIComponent(playerId)}`, "POST"),
  unblock: (playerId: string) => action(`/blocks/${encodeURIComponent(playerId)}`, "DELETE"),
  invite: (playerId: string, roomCode: string, mapId?: MapId) =>
    action("/invites", "POST", { playerId, roomCode, ...(mapId ? { mapId } : {}) }),
};

// ---------------------------------------------------------------- grupos

export type CrewResult = { ok: true; data: MyCrewsResponse } | { ok: false; error: string };

async function crewCall(path: string, method: "GET" | "POST" | "PUT" | "DELETE", body?: object): Promise<CrewResult> {
  const res = await call(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (res.ok) return { ok: true, data: MyCrewsResponseSchema.parse(await res.json()) };
  const err = (await res.json().catch(() => ({}))) as { error?: string };
  return { ok: false, error: err.error ?? `http_${res.status}` };
}

export const crewApi = {
  mine: () => crewCall("/crews", "GET"),
  create: (name: string) => crewCall("/crews", "POST", { name }),
  join: (id: string) => crewCall(`/crews/${encodeURIComponent(id)}/join`, "POST"),
  leave: (id: string) => crewCall(`/crews/${encodeURIComponent(id)}/leave`, "POST"),
  remove: (id: string) => crewCall(`/crews/${encodeURIComponent(id)}`, "DELETE"),
  setActive: (crewId: string | null) => crewCall("/me/crew", "PUT", { crewId }),
  /** convidar um amigo para o grupo: chega-lhe um aviso com "Entrar no grupo" */
  async invite(crewId: string, playerId: string): Promise<"ok" | "already_member" | "not_friends" | "too_soon" | "error"> {
    const res = await call(`/crews/${encodeURIComponent(crewId)}/invite`, { method: "POST", body: JSON.stringify({ playerId }) });
    if (res.ok) return "ok";
    if (res.status === 429) return "too_soon";
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    return err.error === "already_member" || err.error === "not_friends" ? err.error : "error";
  },
  async search(q: string): Promise<CrewCard[]> {
    const res = await call(`/crews/search?q=${encodeURIComponent(q)}`);
    if (!res.ok) throw new Error(`crews/search falhou (${res.status})`);
    return CrewSearchResponseSchema.parse(await res.json()).crews;
  },
  async detail(id: string): Promise<CrewDetailResponse> {
    const res = await call(`/crews/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`crews/${id} falhou (${res.status})`);
    return CrewDetailResponseSchema.parse(await res.json());
  },
};

// ---------------------------------------------------------------- avaliação

export async function sendFeedback(body: FeedbackBody): Promise<"ok" | "too_soon" | "error"> {
  const res = await call("/feedback", { method: "POST", body: JSON.stringify(body) });
  if (res.ok) return "ok";
  return res.status === 429 ? "too_soon" : "error";
}
