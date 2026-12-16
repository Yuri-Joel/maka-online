import { describe, expect, it } from "vitest";
import { AUTH_COOKIE, RankingResponseSchema, levelFromXp } from "@maka/shared";
import { signPlayerToken, signServiceToken, verifyPlayerToken } from "@maka/shared/server";
import { buildApp } from "../src/app";
import { memoryPresence } from "../src/presence";
import { memoryFriends, memoryRepo, memoryStats, memoryCrews } from "./memory";

const env = { NODE_ENV: "test" as const, JWT_SECRET: "r".repeat(40), WEB_ORIGIN: "http://localhost:3000", COOKIE_DOMAIN: undefined };

async function setup() {
  let clock = new Date("2026-12-16T10:00:00Z"); // quarta-feira
  const now = () => clock;
  const players = memoryRepo();
  const stats = memoryStats(players, now);
  const app = await buildApp({ env, players, friends: memoryFriends(players), presence: memoryPresence(), stats, crews: memoryCrews(players), logger: false, now });
  const login = async (nickname: string) => {
    const res = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname } });
    return { id: res.json().player.id as string, cookie: res.cookies.find((c) => c.name === AUTH_COOKIE)!.value };
  };
  const service = async () => ({ authorization: `Bearer ${await signServiceToken("game-server", env.JWT_SECRET)}` });
  const report = async (matchId: string, lines: Array<{ uid: string; kos: number; xp: number; won: boolean }>) =>
    app.inject({ method: "POST", url: "/internal/match-results", headers: await service(), payload: { matchId, mode: "team", players: lines } });
  const ranking = async (qs: string, cookie?: string) => {
    const res = await app.inject({ method: "GET", url: `/rankings?${qs}`, cookies: cookie ? { [AUTH_COOKIE]: cookie } : {} });
    expect(res.statusCode).toBe(200);
    return RankingResponseSchema.parse(res.json());
  };
  return { app, login, report, ranking, setClock: (d: string) => (clock = new Date(d)) };
}

describe("XP e rankings", () => {
  it("só o game-server pode enviar resultados (um token de jogador não serve)", async () => {
    const { app, login } = await setup();
    const ana = await login("Ana");
    const body = { matchId: "m1", mode: "team", players: [{ uid: ana.id, kos: 1, xp: 999, won: true }] };
    expect((await app.inject({ method: "POST", url: "/internal/match-results", payload: body })).statusCode).toBe(401);
    const playerToken = await signPlayerToken({ sub: ana.id, nickname: "Ana", guest: true }, env.JWT_SECRET);
    const res = await app.inject({
      method: "POST",
      url: "/internal/match-results",
      headers: { authorization: `Bearer ${playerToken}` },
      payload: body,
    });
    expect(res.statusCode).toBe(401);
  });

  it("a partida soma XP, KOs e vitórias, uma vez só; o bilhete leva o nível novo", async () => {
    const { app, login, report } = await setup();
    const ana = await login("Ana");
    const r1 = await report("sala:1", [{ uid: ana.id, kos: 3, xp: 210, won: true }]);
    expect(r1.json()).toMatchObject({ counted: 1 });
    // repetida (o game-server tentou outra vez): não conta
    expect((await report("sala:1", [{ uid: ana.id, kos: 3, xp: 210, won: true }])).json()).toMatchObject({ counted: 0 });
    const me = await app.inject({ method: "GET", url: "/me", cookies: { [AUTH_COOKIE]: ana.cookie } });
    expect(me.json().player).toMatchObject({ xp: 210, kos: 3, wins: 1, level: levelFromXp(210) });
    const ticket = await app.inject({ method: "POST", url: "/auth/ticket", cookies: { [AUTH_COOKIE]: ana.cookie } });
    expect((await verifyPlayerToken(ticket.json().token, env.JWT_SECRET))?.level).toBe(levelFromXp(210));
  });

  it("ranking da semana e geral, por KOs e por XP, com o meu lugar e empates", async () => {
    const { login, report, ranking, setClock } = await setup();
    const [ana, beto, carla] = [await login("Ana"), await login("Beto"), await login("Carla")];
    setClock("2026-12-08T12:00:00Z"); // semana passada
    await report("velha", [{ uid: carla.id, kos: 20, xp: 900, won: true }]);
    setClock("2026-12-16T10:00:00Z");
    await report("nova", [
      { uid: ana.id, kos: 5, xp: 200, won: true },
      { uid: beto.id, kos: 5, xp: 120, won: false },
      { uid: carla.id, kos: 1, xp: 50, won: false },
    ]);

    const week = await ranking("period=week&by=kos", carla.cookie);
    expect(week.entries.map((e) => [e.nickname, e.value, e.rank])).toEqual([
      ["Ana", 5, 1],
      ["Beto", 5, 1],
      ["Carla", 1, 3],
    ]);
    expect(week.me).toMatchObject({ nickname: "Carla", rank: 3, value: 1 });
    expect(week.since).toBe("2026-12-13T23:00:00.000Z");

    const all = await ranking("period=all&by=xp");
    expect(all.entries[0]).toMatchObject({ nickname: "Carla", value: 950, rank: 1 });
    expect(all.me).toBeNull();
  });

  it("filtro por província", async () => {
    const { app, login, report, ranking } = await setup();
    const [ana, beto] = [await login("Ana"), await login("Beto")];
    const put = (cookie: string, province: unknown) =>
      app.inject({ method: "PUT", url: "/me/province", cookies: { [AUTH_COOKIE]: cookie }, payload: { province } });
    expect((await put(ana.cookie, "huambo")).json().player.province).toBe("huambo");
    expect((await put(beto.cookie, "lisboa")).statusCode).toBe(400);
    await put(beto.cookie, "luanda");
    await report("m", [
      { uid: ana.id, kos: 2, xp: 80, won: true },
      { uid: beto.id, kos: 4, xp: 90, won: false },
    ]);
    const huambo = await ranking("period=all&by=kos&province=huambo", beto.cookie);
    expect(huambo.entries.map((e) => e.nickname)).toEqual(["Ana"]);
    expect(huambo.me).toBeNull();
    expect((await app.inject({ method: "GET", url: "/rankings?province=lisboa" })).statusCode).toBe(400);
  });
});
