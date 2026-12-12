/**
 * Entrada rápida com um jogador sozinho: os bots entram (uma vez) e ninguém é desligado.
 * Corre 60 s de verdade (projecto "carga", no fim).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { Client } from "@colyseus/sdk";
import { MSG, QUICK_FILL_BOTS, ROOM_NAME, levelBand } from "@maka/shared";
import { signPlayerToken } from "@maka/shared/server";

const SECRET = "q".repeat(40);
process.env.JWT_SECRET = SECRET;
const PORT = 27000 + Math.floor(Math.random() * 1000);

let server: Server;
beforeAll(async () => {
  const { StreetRoom } = await import("../src/rooms/StreetRoom");
  StreetRoom.crowdSize = 0;
  server = new Server({ transport: new WebSocketTransport(), greet: false });
  server.define(ROOM_NAME, StreetRoom).filterBy(["roomCode", "mode", "public", "band"]);
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

describe("entrada rápida sozinho", () => {
  it("60 s: continua ligado, entraram bots (uma vez), nenhum 4001", { timeout: 80_000 }, async () => {
    const c = new Client(`http://localhost:${PORT}`);
    c.auth.token = await signPlayerToken({ sub: "u-sozinho", nickname: "Sozinho", guest: true }, SECRET, "1h");
    // como o web: sala pública de todos contra todos, com a banda de nível
    const room = await c.create(ROOM_NAME, { public: true, mode: "ffa", band: levelBand(1), roomCode: "SZNHPK" });
    const leaves: number[] = [];
    room.onLeave((code: number) => leaves.push(code));
    const notices: string[] = [];
    room.onMessage(MSG.notice, (n: { kind: string }) => notices.push(n.kind));
    let seq = 0;
    const input = setInterval(() => room.send(MSG.input, { seq: ++seq, dx: 0, dz: 0, punch: false }), 50);
    await new Promise((r) => setTimeout(r, 60_000));
    clearInterval(input);
    const players = (room.state as { players: Map<string, { bot: boolean; npc: boolean; police: boolean }> }).players;
    const bots = [...players.values()].filter((p) => p.bot && !p.npc && !p.police).length;
    expect(leaves).toEqual([]);
    expect(room.connection.isOpen).toBe(true);
    expect(bots).toBe(QUICK_FILL_BOTS);
    expect(notices.filter((k) => k === "bots_joined")).toHaveLength(1);
    await room.leave();
  });
});
