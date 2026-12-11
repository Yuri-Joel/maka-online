import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Server, matchMaker } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { Client, type Room } from "@colyseus/sdk";
import { MSG, MatchEndedMessageSchema, PLAYER_SPEED, ROOM_NAME, TICK_DT, type InputMessageIn } from "@maka/shared";
import { signPlayerToken } from "@maka/shared/server";

const SECRET = "t".repeat(40);
process.env.JWT_SECRET = SECRET;
const PORT = 25000 + Math.floor(Math.random() * 1000);
const URL = `http://localhost:${PORT}`;

let server: Server;

beforeAll(async () => {
  const { StreetRoom } = await import("../src/rooms/StreetRoom");
  server = new Server({ transport: new WebSocketTransport(), greet: false });
  server.define(ROOM_NAME, StreetRoom).filterBy(["roomCode"]);
  await server.listen(PORT);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

async function clientFor(sub: string, nickname = sub) {
  const c = new Client(URL);
  c.auth.token = await signPlayerToken({ sub, nickname, guest: true }, SECRET, "1h");
  return c;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 3000) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error("timeout à espera da condição");
    await wait(20);
  }
}

type P = { x: number; z: number; anim: string; lastSeq: number; name: string; team: string };
const me = (room: Room) => (room.state as { players?: Map<string, P> } | undefined)?.players?.get(room.sessionId);

describe("StreetRoom", () => {
  it("recusa entrar sem token ou com token inválido", async () => {
    await expect(new Client(URL).joinOrCreate(ROOM_NAME, { roomCode: "AAAAAA" })).rejects.toThrow();
    const bad = new Client(URL);
    bad.auth.token = "lixo";
    await expect(bad.joinOrCreate(ROOM_NAME, { roomCode: "AAAAAA" })).rejects.toThrow();
  });

  it("entra com JWT, usa o nickname do token e move com inputs", async () => {
    const room = await (await clientFor("u-move", "Kamba")).joinOrCreate(ROOM_NAME, { roomCode: "MOVE22" });
    await until(() => !!me(room));
    expect(me(room)!.name).toBe("Kamba");

    const start = { x: me(room)!.x, z: me(room)!.z };
    for (let seq = 1; seq <= 10; seq++) {
      const input: InputMessageIn = { seq, dx: 0, dz: 1, punch: false };
      room.send(MSG.input, input);
      await wait(50);
    }
    await until(() => me(room)!.lastSeq === 10);
    expect(me(room)!.z - start.z).toBeCloseTo(10 * PLAYER_SPEED * TICK_DT, 1);
    expect(me(room)!.x).toBeCloseTo(start.x, 3);
    await room.leave();
  });

  it("ignora inputs inválidos", async () => {
    const room = await (await clientFor("u-bad")).joinOrCreate(ROOM_NAME, { roomCode: "BADBAD" });
    await until(() => !!me(room));
    const start = { x: me(room)!.x, z: me(room)!.z };
    room.send(MSG.input, { seq: 1, dx: 50, dz: 0, punch: false });
    room.send(MSG.input, { seq: "x" });
    room.send(MSG.input, null);
    await wait(250);
    expect(me(room)!.x).toBe(start.x);
    expect(me(room)!.lastSeq).toBe(0);
    await room.leave();
  });

  it("soco muda a animação e volta a idle", async () => {
    const room = await (await clientFor("u-punch")).joinOrCreate(ROOM_NAME, { roomCode: "PUNCH2" });
    await until(() => !!me(room));
    room.send(MSG.input, { seq: 1, dx: 0, dz: 0, punch: true });
    await until(() => me(room)!.anim === "punch_l");
    await until(() => me(room)!.anim === "idle", 1000);
    await room.leave();
  });

  it("um pontapé entre equipas tira vida e envia o evento hit", async () => {
    const a = await (await clientFor("u-red", "Red")).joinOrCreate(ROOM_NAME, { roomCode: "FIGHT2", team: "red" });
    const b = await (await clientFor("u-blue", "Blue")).joinById(a.roomId, { team: "blue" });
    await until(() => !!me(a) && !!me(b) && !!(a.state as { players: Map<string, P> }).players.get(b.sessionId));
    const hit = new Promise<{ kind: string; damage: number }>((res) => b.onMessage(MSG.hit, res));
    // A anda até ficar colado a B e dá um pontapé
    let seq = 0;
    for (let i = 0; i < 200; i++) {
      const A = me(a)!;
      const B = (a.state as { players: Map<string, P> }).players.get(b.sessionId)!;
      const dx = B.x - A.x;
      const dz = B.z - A.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.0) break;
      a.send(MSG.input, { seq: ++seq, dx: dx / d, dz: dz / d, punch: false });
      await wait(50);
    }
    a.send(MSG.input, { seq: ++seq, dx: 0, dz: 0, punch: false, kick: true });
    const ev = await hit;
    expect(ev.kind).toBe("kick");
    await until(() => (me(b) as P & { hp: number }).hp < 100);
    // o golpe aumentou o MAKA
    await until(() => ((a.state as { heat?: number }).heat ?? 0) > 0);
    await Promise.all([a.leave(), b.leave()]);
  });

  it("dois jogadores que pedem a mesma equipa ficam em equipas contrárias (senão ninguém luta)", async () => {
    const a = await (await clientFor("u-same-a")).joinOrCreate(ROOM_NAME, { roomCode: "SAME22", team: "blue" });
    const b = await (await clientFor("u-same-b")).joinById(a.roomId, { team: "blue" });
    await until(() => !!me(a) && !!me(b));
    expect(new Set([me(a)!.team, me(b)!.team]).size).toBe(2);
    // o bairro começa com armas no chão
    const weapons = (a.state as { weapons?: { size: number } }).weapons;
    expect(weapons?.size ?? 0).toBeGreaterThan(0);
    await Promise.all([a.leave(), b.leave()]);
  });

  it("máximo 12 jogadores, 6 por equipa; códigos separam salas", async () => {
    const rooms: Room[] = [];
    for (let i = 0; i < 12; i++) {
      rooms.push(await (await clientFor(`u-full-${i}`)).joinOrCreate(ROOM_NAME, { roomCode: "FULL66" }));
    }
    expect(new Set(rooms.map((r) => r.roomId)).size).toBe(1);
    await expect((await clientFor("u-full-13")).joinById(rooms[0]!.roomId)).rejects.toThrow();

    // equipas equilibradas: 6 + 6
    await until(() => (rooms[0]!.state as { players: Map<string, P> }).players.size === 12);
    const teams: string[] = [];
    (rooms[0]!.state as { players: Map<string, P> }).players.forEach((p) => teams.push(p.team));
    expect(teams.filter((t) => t === "red").length).toBe(6);

    const other = await (await clientFor("u-other")).joinOrCreate(ROOM_NAME, { roomCode: "OTHER2" });
    expect(other.roomId).not.toBe(rooms[0]!.roomId);

    await Promise.all([...rooms, other].map((r) => r.leave()));
  });

  it("a mesma conta a entrar outra vez substitui a sessão antiga (recarregar a página)", async () => {
    const first = await (await clientFor("u-dup", "Dup")).joinOrCreate(ROOM_NAME, { roomCode: "DUPDUP" });
    await until(() => !!me(first));
    const kicked = new Promise<number>((res) => first.onLeave((code) => res(code)));

    const second = await (await clientFor("u-dup", "Dup")).joinById(first.roomId);
    expect(await kicked).toBe(4001);
    await until(() => !!me(second));
    const players = (second.state as { players: Map<string, P> }).players;
    await until(() => players.size === 1);
    await second.leave();
  });

  it("responde ao ping", async () => {
    const room = await (await clientFor("u-ping")).joinOrCreate(ROOM_NAME, { roomCode: "PINGGG" });
    const got = new Promise<number>((res) => room.onMessage(MSG.pong, (m: { t: number }) => res(m.t)));
    room.send(MSG.ping, { t: 123 });
    expect(await got).toBe(123);
    await room.leave();
  });

  it("quando o tempo acaba, todos recebem o fim da partida com o código da sala seguinte", async () => {
    const a = await (await clientFor("u-end-a")).joinOrCreate(ROOM_NAME, { roomCode: "FIMAAA", team: "red" });
    const b = await (await clientFor("u-end-b")).joinOrCreate(ROOM_NAME, { roomCode: "FIMAAA", team: "blue" });
    const got: unknown[] = [];
    a.onMessage(MSG.matchEnded, (m) => got.push(m));
    b.onMessage(MSG.matchEnded, (m) => got.push(m));
    await until(() => !!me(a) && !!me(b));

    // acelera o relógio da sala: faltam 100 ms
    const inst = matchMaker.getLocalRoomById(a.roomId) as unknown as { state: { timeLeftMs: number } };
    inst.state.timeLeftMs = 100;
    await until(() => got.length === 2);

    const [ma, mb] = got.map((m) => MatchEndedMessageSchema.parse(m));
    expect(ma!.reason).toBe("time_up");
    expect(ma!.winner).toBe("draw");
    expect(ma!.nextRoomCode).toBe(mb!.nextRoomCode); // os dois vão para a mesma sala nova
    await a.leave();
    await b.leave();
  });
});
