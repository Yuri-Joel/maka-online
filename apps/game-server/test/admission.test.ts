/**
 * Fila de espera: com o servidor cheio quem chega espera a sua vez; ao abrir, entram por ordem e aos poucos;
 * quem está a jogar não é afectado.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { Client } from "@colyseus/sdk";
import { QUEUE_STALE_MS, ROOM_NAME, SERVER_BUSY_CODE, parseBusy } from "@maka/shared";
import { signPlayerToken } from "@maka/shared/server";
import { AdmissionQueue, DEFAULT_LIMITS, overloadReason, type Load } from "../src/admission";

const lim = { ...DEFAULT_LIMITS, admitPerWindow: 2, admitWindowMs: 2_000 };

describe("AdmissionQueue", () => {
  it("livre e sem fila: entra logo", () => {
    const q = new AdmissionQueue(lim);
    expect(q.decide("aaaaaaaa1", "u1", false, 0)).toEqual({ ok: true });
    expect(q.decide(undefined, "u2", false, 0)).toEqual({ ok: true });
    expect(q.size).toBe(0);
  });

  it("cheio: fila por ordem de chegada; ao abrir entram aos poucos e pela ordem", () => {
    const q = new AdmissionQueue(lim);
    const ids = ["fila-0001", "fila-0002", "fila-0003", "fila-0004"];
    ids.forEach((id, i) => expect(q.decide(id, `u${i}`, true, 0)).toEqual({ ok: false, status: { position: i + 1, total: i + 1 } }));
    // voltar a perguntar não muda o lugar
    expect(q.decide("fila-0003", "u2", true, 1000)).toEqual({ ok: false, status: { position: 3, total: 4 } });
    // abriu: o 3.º ainda não (só 2 por janela), o 1.º e o 2.º sim
    expect(q.decide("fila-0003", "u2", false, 3000).ok).toBe(false);
    expect(q.decide("fila-0001", "u0", false, 3000)).toEqual({ ok: true });
    expect(q.decide("fila-0002", "u1", false, 3000)).toEqual({ ok: true });
    // janela gasta: o 3.º (agora 1.º) espera pela próxima
    expect(q.decide("fila-0003", "u2", false, 3100)).toEqual({ ok: false, status: { position: 1, total: 2 } });
    // quem chega sem estar na fila não passa à frente
    expect(q.decide("novo-0005", "u9", false, 5500)).toEqual({ ok: false, status: { position: 3, total: 3 } });
    expect(q.decide("fila-0003", "u2", false, 5500)).toEqual({ ok: true });
    // o admitido tem passe: os pedidos seguintes da mesma entrada (procurar sala, criar) passam
    expect(q.decide("fila-0001", "u0", true, 10_000)).toEqual({ ok: true });
  });

  it("quem deixa de perguntar sai da fila; uma conta = um lugar", () => {
    const q = new AdmissionQueue(lim);
    q.decide("velho-001", "u1", true, 0);
    q.decide("outro-001", "u2", true, 0);
    q.decide("outro-002", "u2", true, 0); // o mesmo jogador noutro separador: substitui
    expect(q.size).toBe(2);
    expect(q.decide("outro-002", "u2", true, QUEUE_STALE_MS + 1)).toEqual({ ok: false, status: { position: 1, total: 1 } });
  });
});

describe("overloadReason", () => {
  const ok: Load = { elu: 0.3, rssMb: 200, freeMemMb: 800, redisRatio: 0.1, rooms: 3, players: 10 };
  it("detecta processador, memória, Redis e lotação, com folga para voltar", () => {
    expect(overloadReason(ok, DEFAULT_LIMITS, false)).toBeNull();
    expect(overloadReason({ ...ok, elu: 0.9 }, DEFAULT_LIMITS, false)).toMatch(/processador/);
    expect(overloadReason({ ...ok, elu: 0.8 }, DEFAULT_LIMITS, false)).toBeNull();
    // já cheio: com 80% ainda não abre (precisa de descer abaixo de resumeElu)
    expect(overloadReason({ ...ok, elu: 0.8 }, DEFAULT_LIMITS, true)).toMatch(/processador/);
    expect(overloadReason({ ...ok, rssMb: 1000 }, DEFAULT_LIMITS, false)).toMatch(/memória do jogo/);
    expect(overloadReason({ ...ok, freeMemMb: 100 }, DEFAULT_LIMITS, false)).toMatch(/memória livre/);
    expect(overloadReason({ ...ok, redisRatio: 0.95 }, DEFAULT_LIMITS, false)).toMatch(/Redis/);
    expect(overloadReason({ ...ok, redisRatio: null }, DEFAULT_LIMITS, false)).toBeNull();
    expect(overloadReason({ ...ok, rooms: 60 }, DEFAULT_LIMITS, false)).toMatch(/salas/);
    expect(overloadReason({ ...ok, players: 300 }, DEFAULT_LIMITS, false)).toMatch(/jogadores/);
  });
});

const SECRET = "f".repeat(40);
process.env.JWT_SECRET = SECRET;
const PORT = 28000 + Math.floor(Math.random() * 1000);
let server: Server;
let Room: typeof import("../src/rooms/StreetRoom").StreetRoom;

beforeAll(async () => {
  Room = (await import("../src/rooms/StreetRoom")).StreetRoom;
  Room.crowdSize = 0;
  server = new Server({ transport: new WebSocketTransport(), greet: false });
  server.define(ROOM_NAME, Room).filterBy(["roomCode", "mode", "public", "band"]);
  await server.listen(PORT);
});
afterAll(async () => {
  Room.load = { busy: false };
  await server.gracefullyShutdown(false);
});

async function client(uid: string) {
  const c = new Client(`http://localhost:${PORT}`);
  c.auth.token = await signPlayerToken({ sub: uid, nickname: uid, guest: true }, SECRET, "1h");
  return c;
}

describe("sala com o servidor cheio", () => {
  it("quem está a jogar continua; quem chega recebe o lugar na fila e entra quando abre", async () => {
    Room.admission = new AdmissionQueue({ ...DEFAULT_LIMITS });
    Room.load = { busy: false };
    const a = await (await client("fila-a")).joinOrCreate(ROOM_NAME, { roomCode: "FLAQ22", queueId: "fila-aaaa" });

    Room.load = { busy: true };
    const b = await client("fila-b");
    const err = await b.joinOrCreate(ROOM_NAME, { roomCode: "FLAQ22", queueId: "fila-bbbb" }).catch((e: unknown) => e);
    expect((err as { code?: number }).code).toBe(SERVER_BUSY_CODE);
    expect(parseBusy((err as Error).message)).toEqual({ position: 1, total: 1 });
    expect(a.connection.isOpen).toBe(true);

    Room.load = { busy: false };
    const joined = await b.joinOrCreate(ROOM_NAME, { roomCode: "FLAQ22", queueId: "fila-bbbb" });
    expect(joined.roomId).toBe(a.roomId);
    await joined.leave();
    await a.leave();
  });
});
