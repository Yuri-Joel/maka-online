import { describe, expect, it } from "vitest";
import { AUTH_COOKIE, NotificationSchema, type Notification } from "@maka/shared";
import { buildApp } from "../src/app";
import { memoryPresence } from "../src/presence";
import { memoryFriends, memoryRepo, memoryStats, memoryCrews } from "./memory";

const env = {
  NODE_ENV: "test" as const,
  JWT_SECRET: "x".repeat(40),
  WEB_ORIGIN: "http://localhost:3000",
  COOKIE_DOMAIN: undefined,
};

async function setup() {
  const players = memoryRepo();
  const presence = memoryPresence();
  const app = await buildApp({ env, players, friends: memoryFriends(players), presence, stats: memoryStats(players), crews: memoryCrews(players), logger: false });
  /** cria um jogador e devolve o id e uma função para chamar a api com o cookie dele */
  async function user(nickname: string) {
    const res = await app.inject({ method: "POST", url: "/auth/guest", payload: { nickname } });
    const token = res.cookies.find((c) => c.name === AUTH_COOKIE)!.value;
    const id: string = res.json().player.id;
    const call = (method: "GET" | "POST" | "DELETE", url: string, payload?: object) =>
      app.inject({ method, url, cookies: { [AUTH_COOKIE]: token }, ...(payload ? { payload } : {}) });
    return { id, token, call };
  }
  return { app, presence, user };
}

describe("amigos", () => {
  it("pedir, aceitar e aparecer na lista dos dois", async () => {
    const { user } = await setup();
    const a = await user("Ana");
    const b = await user("Bento");

    const req = await a.call("POST", "/friends/requests", { playerId: b.id });
    expect(req.json()).toEqual({ relation: "outgoing" });
    expect((await a.call("GET", "/friends")).json().outgoing.map((p: { id: string }) => p.id)).toEqual([b.id]);
    expect((await b.call("GET", "/friends")).json().incoming.map((p: { id: string }) => p.id)).toEqual([a.id]);

    expect((await b.call("POST", `/friends/requests/${a.id}/accept`)).statusCode).toBe(200);
    const la = (await a.call("GET", "/friends")).json();
    expect(la.friends.map((p: { id: string }) => p.id)).toEqual([b.id]);
    expect(la.outgoing).toEqual([]);
    expect((await b.call("GET", "/friends")).json().friends[0].nickname).toBe("Ana");
  });

  it("pedir a quem já me pediu aceita logo", async () => {
    const { user } = await setup();
    const a = await user("Ana");
    const b = await user("Bento");
    await a.call("POST", "/friends/requests", { playerId: b.id });
    expect((await b.call("POST", "/friends/requests", { playerId: a.id })).json()).toEqual({ relation: "friends" });
  });

  it("recusar, cancelar e remover", async () => {
    const { user } = await setup();
    const a = await user("Ana");
    const b = await user("Bento");
    await a.call("POST", "/friends/requests", { playerId: b.id });
    expect((await b.call("DELETE", `/friends/requests/${a.id}`)).statusCode).toBe(204);
    expect((await a.call("GET", "/friends")).json().outgoing).toEqual([]);

    await a.call("POST", "/friends/requests", { playerId: b.id });
    expect((await a.call("DELETE", `/friends/requests/${b.id}`)).statusCode).toBe(204);
    expect((await b.call("GET", "/friends")).json().incoming).toEqual([]);

    await a.call("POST", "/friends/requests", { playerId: b.id });
    await b.call("POST", `/friends/requests/${a.id}/accept`);
    expect((await b.call("DELETE", `/friends/${a.id}`)).statusCode).toBe(204);
    expect((await a.call("GET", "/friends")).json().friends).toEqual([]);
  });

  it("bloquear desfaz a amizade e impede pedidos dos dois lados; quem foi bloqueado não sabe", async () => {
    const { user } = await setup();
    const a = await user("Ana");
    const b = await user("Bento");
    await a.call("POST", "/friends/requests", { playerId: b.id });
    await b.call("POST", `/friends/requests/${a.id}/accept`);

    expect((await b.call("POST", `/blocks/${a.id}`)).statusCode).toBe(204);
    expect((await a.call("GET", "/friends")).json().friends).toEqual([]);
    expect((await b.call("GET", "/friends")).json().blocked.map((p: { id: string }) => p.id)).toEqual([a.id]);
    expect((await a.call("POST", "/friends/requests", { playerId: b.id })).statusCode).toBe(403);
    expect((await b.call("POST", "/friends/requests", { playerId: a.id })).statusCode).toBe(403);
    // na procura, quem me bloqueou não aparece
    expect((await a.call("GET", "/players/search?q=bent")).json().players).toEqual([]);

    expect((await b.call("DELETE", `/blocks/${a.id}`)).statusCode).toBe(204);
    expect((await a.call("POST", "/friends/requests", { playerId: b.id })).json()).toEqual({ relation: "outgoing" });
  });

  it("procurar por nome mostra a relação", async () => {
    const { user } = await setup();
    const a = await user("Ana");
    const b = await user("Kamba Zé");
    await user("Kambuta");
    await a.call("POST", "/friends/requests", { playerId: b.id });
    const r = (await a.call("GET", "/players/search?q=KAMB")).json().players;
    expect(r.map((p: { nickname: string; relation: string }) => [p.nickname, p.relation])).toEqual([
      ["Kamba Zé", "outgoing"],
      ["Kambuta", "none"],
    ]);
    expect((await a.call("GET", "/players/search?q=k")).json().players).toEqual([]);
  });

  it("não pode pedir a si mesmo nem a quem não existe; sem sessão é 401", async () => {
    const { app, user } = await setup();
    const a = await user("Ana");
    expect((await a.call("POST", "/friends/requests", { playerId: a.id })).statusCode).toBe(400);
    expect((await a.call("POST", "/friends/requests", { playerId: "ninguem" })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: "/friends" })).statusCode).toBe(401);
  });

  it("lista com presença: em jogo primeiro, com o código da sala", async () => {
    const { user, presence } = await setup();
    const a = await user("Ana");
    const b = await user("Bento");
    const c = await user("Carla");
    for (const f of [b, c]) {
      await a.call("POST", "/friends/requests", { playerId: f.id });
      await f.call("POST", `/friends/requests/${a.id}/accept`);
    }
    presence.setMatch(c.id, "ABC234");
    await presence.touchOnline(b.id);
    const friends = (await a.call("GET", "/friends")).json().friends;
    expect(friends.map((f: { nickname: string; presence: unknown }) => [f.nickname, f.presence])).toEqual([
      ["Carla", { status: "in_match", roomCode: "ABC234" }],
      ["Bento", { status: "online" }],
    ]);
  });

  it("convites só a amigos e não mais de um a cada 10 s", async () => {
    const { user } = await setup();
    const a = await user("Ana");
    const b = await user("Bento");
    const invite = () => a.call("POST", "/invites", { playerId: b.id, roomCode: "SALA22" });
    expect((await invite()).statusCode).toBe(403);
    await a.call("POST", "/friends/requests", { playerId: b.id });
    await b.call("POST", `/friends/requests/${a.id}/accept`);
    expect((await invite()).statusCode).toBe(204);
    expect((await invite()).statusCode).toBe(429);
    expect((await a.call("POST", "/invites", { playerId: b.id, roomCode: "x" })).statusCode).toBe(400);
  });

  it("tempo real: pedido, aceitação, convite e presença chegam pelo WebSocket", async () => {
    const { app, user } = await setup();
    await app.ready();
    const a = await user("Ana");
    const b = await user("Bento");

    const inbox: Notification[] = [];
    const ws = await app.injectWS("/ws", { headers: { cookie: `${AUTH_COOKIE}=${b.token}` } });
    ws.on("message", (raw: Buffer) => inbox.push(NotificationSchema.parse(JSON.parse(String(raw)))));
    const waitFor = async (type: Notification["type"]) => {
      for (let i = 0; i < 100 && !inbox.some((n) => n.type === type); i++) await new Promise((r) => setTimeout(r, 10));
      return inbox.find((n) => n.type === type);
    };

    await a.call("POST", "/friends/requests", { playerId: b.id });
    expect((await waitFor("friend_request"))?.type === "friend_request" && inbox[0]!.type).toBe("friend_request");

    // b aceita; a abre o jogo e b vê-o ficar online
    await b.call("POST", `/friends/requests/${a.id}/accept`);
    const wsA = await app.injectWS("/ws", { headers: { cookie: `${AUTH_COOKIE}=${a.token}` } });
    expect(await waitFor("presence")).toMatchObject({ playerId: a.id, status: "online" });

    await a.call("POST", "/invites", { playerId: b.id, roomCode: "SALA22", mapId: "ilha" });
    expect(await waitFor("invite")).toMatchObject({ roomCode: "SALA22", mapId: "ilha", from: { nickname: "Ana" } });

    // sem cookie: fecha logo
    const closed = new Promise<number>((resolve) => {
      void app.injectWS("/ws").then((bad) => bad.on("close", (code: number) => resolve(code)));
    });
    expect(await closed).toBe(4001);
    wsA.terminate();
    ws.terminate();
  });
});
