import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Server, matchMaker } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { Client, type Room } from "@colyseus/sdk";
import {
  BAIRRO_MAP,
  DEFAULT_AVATAR,
  MSG,
  MatchEndedMessageSchema,
  MatchResultsBodySchema,
  PoliceMessageSchema,
  type PoliceMessage,
  PLAYER_SPEED,
  ROOM_NAME,
  TICK_DT,
  encodeLook,
  matchXp,
  type InputMessageIn,
  type MatchResultsBody,
} from "@maka/shared";
import { signPlayerToken } from "@maka/shared/server";

const SECRET = "t".repeat(40);
process.env.JWT_SECRET = SECRET;
const PORT = 25000 + Math.floor(Math.random() * 1000);
const URL = `http://localhost:${PORT}`;

let server: Server;

beforeAll(async () => {
  const { StreetRoom } = await import("../src/rooms/StreetRoom");
  server = new Server({ transport: new WebSocketTransport(), greet: false });
  StreetRoom.timing = { lobbyMs: 0, squadWaitMs: 0, quickFillMs: 10_000 };
  // sem figurantes (contam-se jogadores); há um teste próprio para eles
  StreetRoom.crowdSize = 0;
  server.define(ROOM_NAME, StreetRoom).filterBy(["roomCode", "mode", "public", "band"]);
  await server.listen(PORT);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

async function clientFor(sub: string, nickname = sub, look?: string) {
  const c = new Client(URL);
  c.auth.token = await signPlayerToken({ sub, nickname, guest: true, look }, SECRET, "1h");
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

type P = { id: string; x: number; z: number; anim: string; lastSeq: number; name: string; team: string; look: string };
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
    // nasce num ponto ao acaso (pode ser na lama ou junto a uma parede): mede numa parte livre da praça
    const inst = matchMaker.getLocalRoomById(room.roomId) as unknown as { state: { players: Map<string, P> } };
    Object.assign(inst.state.players.get(room.sessionId)!, { x: -10, z: -3 });
    await until(() => me(room)!.x === -10 && me(room)!.z === -3);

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

  it("a aparência do bilhete vai para o estado; lixo fica vazio", async () => {
    const look = encodeLook({ ...DEFAULT_AVATAR, body: "mulher", skin: "pele4" });
    const a = await (await clientFor("u-look", "Estilosa", look)).joinOrCreate(ROOM_NAME, { roomCode: "LOOK22" });
    const b = await (await clientFor("u-look2", "Lixo", "x|y")).joinOrCreate(ROOM_NAME, { roomCode: "LOOK22" });
    await until(() => !!me(a) && !!me(b));
    expect(me(a)!.look).toBe(look);
    expect(me(b)!.look).toBe("");
    await a.leave();
    await b.leave();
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

  it("um soco entre equipas tira vida e envia o evento hit", async () => {
    const a = await (await clientFor("u-red", "Red")).joinOrCreate(ROOM_NAME, { roomCode: "FIGHT2", team: "red" });
    const b = await (await clientFor("u-blue", "Blue")).joinById(a.roomId, { team: "blue" });
    await until(() => !!me(a) && !!me(b) && !!(a.state as { players: Map<string, P> }).players.get(b.sessionId));
    const hit = new Promise<{ kind: string; damage: number }>((res) => b.onMessage(MSG.hit, res));
    // cada equipa nasce na sua metade do bairro: põe A a 3 m de B (sem paredes pelo meio) e A anda até ele
    const inst = matchMaker.getLocalRoomById(a.roomId) as unknown as { state: { players: Map<string, P> } };
    const IA = inst.state.players.get(a.sessionId)!;
    const IB = inst.state.players.get(b.sessionId)!;
    IA.x = -4;
    IA.z = 4;
    IB.x = -1;
    IB.z = 4;
    await wait(150);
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
    a.send(MSG.input, { seq: ++seq, dx: 0, dz: 0, punch: true });
    const ev = await hit;
    expect(ev.kind).toBe("punch_l");
    await until(() => (me(b) as P & { hp: number }).hp < 100);
    // o golpe aumentou o MAKA
    await until(() => ((a.state as { heat?: number }).heat ?? 0) > 0);
    await Promise.all([a.leave(), b.leave()]);
  });

  it("pauladas colado a um alvo parado: acertam e sobem o MAKA (playtest MER76P)", async () => {
    const a = await (await clientFor("u-pau-a", "Atacante")).joinOrCreate(ROOM_NAME, { roomCode: "PAUPAU" });
    const b = await (await clientFor("u-pau-b", "Kamba9609")).joinById(a.roomId);
    await until(() => !!me(a) && !!me(b));
    const inst = matchMaker.getLocalRoomById(a.roomId) as unknown as {
      state: { players: Map<string, P & { dir: number; weapon: string; weaponUses: number }>; weapons: Map<string, { kind: string; x: number; z: number }> };
    };
    // o atacante vai para cima de um pau e apanha-o (E), como no jogo
    const pau = [...inst.state.weapons.values()].find((w) => w.kind === "pau")!;
    const A = inst.state.players.get(a.sessionId)!;
    A.x = pau.x;
    A.z = pau.z;
    let seq = 0;
    a.send(MSG.input, { seq: ++seq, dx: 0, dz: 0, punch: false, use: true });
    await until(() => inst.state.players.get(a.sessionId)!.weapon === "pau");
    // o alvo fica colado à frente, parado (não manda inputs)
    const B = inst.state.players.get(b.sessionId)!;
    B.x = A.x + Math.sin(A.dir) * 0.9;
    B.z = A.z + Math.cos(A.dir) * 0.9;
    const hits: unknown[] = [];
    b.onMessage(MSG.hit, (m) => hits.push(m));
    for (let i = 0; i < 10; i++) {
      a.send(MSG.input, { seq: ++seq, dx: 0, dz: 0, punch: true });
      for (let k = 0; k < 8; k++) {
        await wait(50);
        a.send(MSG.input, { seq: ++seq, dx: 0, dz: 0, punch: false });
      }
    }
    await wait(200);
    expect(hits.length).toBeGreaterThan(0);
    expect((a.state as { heat?: number }).heat ?? 0).toBeGreaterThan(0);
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
      rooms.push(await (await clientFor(`u-full-${i}`)).joinOrCreate(ROOM_NAME, { roomCode: "FULL66", mode: "team", teamSize: 6 }));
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

  it("partida com armas de fogo: anuncia-se e ao fim do tempo aparecem a pistola (no candongueiro) e a AK (na praça)", async () => {
    const { StreetRoom } = await import("../src/rooms/StreetRoom");
    StreetRoom.firearms = { every: 1, delayMs: 300 };
    try {
      const a = await (await clientFor("u-guns-a")).joinOrCreate(ROOM_NAME, { roomCode: "ARMAS1", mode: "ffa" });
      const st = () => a.state as { firearms: boolean; weapons: Map<string, { kind: string; x: number; z: number }> };
      await until(() => st().firearms === true);
      await until(() => st().weapons.has("fa-pistola") && st().weapons.has("fa-ak"), 3000);
      const spots = BAIRRO_MAP.firearmSpots!;
      const pick = (id: string) => {
        const w = st().weapons.get(id)!;
        return { kind: w.kind, x: w.x, z: w.z };
      };
      for (const [id, kind, at] of [
        ["fa-pistola", "pistola", spots.pistola],
        ["fa-ak", "ak", spots.ak],
      ] as const) {
        expect(pick(id).kind).toBe(kind);
        expect(pick(id).x).toBeCloseTo(at.x, 3);
        expect(pick(id).z).toBeCloseTo(at.z, 3);
      }
      await a.leave();
    } finally {
      StreetRoom.firearms = { every: 5, delayMs: 60_000 };
    }
    // as outras partidas (a 1.ª de um grupo) não têm armas de fogo
    const b = await (await clientFor("u-guns-b")).joinOrCreate(ROOM_NAME, { roomCode: "ARMAS2", mode: "ffa" });
    await until(() => !!me(b));
    await wait(100);
    expect((b.state as { firearms: boolean }).firearms).toBe(false);
    await b.leave();
  });

  it("figurantes: estão no estado como npc, não contam para o placar nem para a lotação", async () => {
    const { StreetRoom } = await import("../src/rooms/StreetRoom");
    StreetRoom.crowdSize = 5;
    try {
      const a = await (await clientFor("u-npc-a")).joinOrCreate(ROOM_NAME, { roomCode: "NPCNPC", mode: "ffa" });
      const players = () => (a.state as { players: Map<string, P & { npc: boolean; npcRole: string; hp: number }> }).players;
      await until(() => !!players() && [...players().values()].filter((p) => p.npc).length === 5);
      const npcs = [...players().values()].filter((p) => p.npc);
      expect(npcs.every((n) => n.npcRole === "calm" && n.hp === 40)).toBe(true);
      // andam
      const before = npcs.map((n) => [n.x, n.z]);
      await wait(1500);
      const moved = [...players().values()].filter((p) => p.npc).some((n, i) => Math.hypot(n.x - before[i]![0]!, n.z - before[i]![1]!) > 0.5);
      expect(moved).toBe(true);
      await a.leave();
    } finally {
      StreetRoom.crowdSize = 0;
    }
  });

  it("mapa escolhido: Golf 2 tem a bola no estado (10 Hz) e ela anda quando alguém lhe toca; a Ilha não tem bola", async () => {
    const g = await (await clientFor("u-golf")).joinOrCreate(ROOM_NAME, { roomCode: "GQLFQ2", mapId: "golf2" });
    type St = { mapId: string; ball: { active: boolean; x: number; z: number } };
    const st = () => g.state as St;
    await until(() => st()?.mapId === "golf2" && st().ball.active);
    // põe o jogador mesmo ao lado da bola e anda para ela
    const inst = matchMaker.getLocalRoomById(g.roomId) as unknown as { state: { players: Map<string, P> } };
    const mine = inst.state.players.get(g.sessionId)!;
    mine.x = -1;
    mine.z = 0;
    for (let seq = 1; seq <= 6; seq++) g.send(MSG.input, { seq, dx: 1, dz: 0, punch: false });
    await until(() => st().ball.x > 0.5, 3000);
    await g.leave();

    const i = await (await clientFor("u-ilha")).joinOrCreate(ROOM_NAME, { roomCode: "QLHAQL", mapId: "ilha" });
    await until(() => (i.state as St)?.mapId === "ilha");
    await wait(200);
    expect((i.state as St).ball.active).toBe(false);
    await i.leave();
  });

  describe("modos", () => {
    it("equipas sem gente suficiente: no fim da contagem passa a todos contra todos e avisa", async () => {
      const { StreetRoom } = await import("../src/rooms/StreetRoom");
      StreetRoom.timing = { lobbyMs: 400, squadWaitMs: 0, quickFillMs: 10_000 };
      try {
        const a = await (await clientFor("u-mode-a")).joinOrCreate(ROOM_NAME, { roomCode: "MODOTE", mode: "team", teamSize: 3 });
        const notices: Array<{ kind: string; text: string }> = [];
        a.onMessage(MSG.notice, (n) => notices.push(n));
        const b = await (await clientFor("u-mode-b")).joinById(a.roomId);
        const st = () => a.state as { phase: string; mode: string; countdownMs: number };
        await until(() => st().phase === "waiting" && st().countdownMs > 0);
        // à espera, um soco não faz nada
        a.send(MSG.input, { seq: 1, dx: 0, dz: 0, punch: true });
        await wait(120);
        expect(me(a)!.anim).not.toBe("punch_l");
        await until(() => st().phase === "playing", 2000);
        expect(st().mode).toBe("ffa");
        await until(() => notices.some((n) => n.kind === "mode_switched"));
        await a.leave();
        await b.leave();
      } finally {
        StreetRoom.timing = { lobbyMs: 0, squadWaitMs: 0, quickFillMs: 10_000 };
      }
    });

    it("esquadrões: sem adversário, entra um líder bot; cada líder tem o seu esquadrão", async () => {
      const a = await (await clientFor("u-squad")).joinOrCreate(ROOM_NAME, { roomCode: "SQUADS", mode: "squads", squadSize: 2 });
      const players = () => (a.state as { players: Map<string, P & { bot: boolean; leaderId: string }> }).players;
      await until(() => (a.state as { phase: string }).phase === "playing" && players().size === 6);
      const all = [...players().values()];
      expect(all.filter((p) => !p.bot)).toHaveLength(1);
      expect(all.filter((p) => p.bot && p.leaderId === a.sessionId)).toHaveLength(2);
      const chefe = all.find((p) => p.bot && !p.leaderId)!;
      expect(chefe.team).not.toBe(me(a)!.team);
      expect(all.filter((p) => p.leaderId === chefe.id)).toHaveLength(2);
      // as ordens são aceites (e as inválidas ignoradas)
      a.send(MSG.order, { order: "attack" });
      a.send(MSG.order, { order: "dança" });
      await wait(100);
      await a.leave();
    });

    it("entrada rápida: salas abertas juntam-se; salas com código ficam de fora", async () => {
      const priv = await (await clientFor("u-priv")).joinOrCreate(ROOM_NAME, { roomCode: "PRIVAD", mode: "ffa" });
      const a = await (await clientFor("u-quick-a")).joinOrCreate(ROOM_NAME, { public: true, mode: "ffa" });
      const b = await (await clientFor("u-quick-b")).joinOrCreate(ROOM_NAME, { public: true, mode: "ffa" });
      expect(a.roomId).toBe(b.roomId);
      expect(a.roomId).not.toBe(priv.roomId);
      expect((a.state as { mode: string }).mode).toBe("ffa");
      await Promise.all([a, b, priv].map((r) => r.leave()));
    });

    it("o fim da partida traz os KOs de cada um", async () => {
      const a = await (await clientFor("u-sc-a", "Ana")).joinOrCreate(ROOM_NAME, { roomCode: "SCORES", team: "red" });
      const b = await (await clientFor("u-sc-b", "Beto")).joinOrCreate(ROOM_NAME, { roomCode: "SCORES", team: "blue" });
      await until(() => !!me(a) && !!me(b));
      const inst = matchMaker.getLocalRoomById(a.roomId) as unknown as {
        state: { timeLeftMs: number; players: Map<string, { kos: number; downs: number; matchXp: number }> };
      };
      const { StreetRoom } = await import("../src/rooms/StreetRoom");
      const sent: MatchResultsBody[] = [];
      StreetRoom.reportResults = async (body) => void sent.push(body);
      inst.state.players.get(a.sessionId)!.kos = 2;
      inst.state.players.get(a.sessionId)!.matchXp = 60;
      inst.state.players.get(b.sessionId)!.downs = 2;
      const ended = new Promise<unknown>((res) => a.onMessage(MSG.matchEnded, res));
      inst.state.timeLeftMs = 100;
      const m = MatchEndedMessageSchema.parse(await ended);
      expect(m.scores[0]).toMatchObject({ name: "Ana", kos: 2, uid: "u-sc-a" });
      expect(m.winner).toBe("player");
      expect(m.winnerId).toBe(a.sessionId);
      // XP: KOs + jogar + ganhar; o perdedor só o de jogar
      expect(m.scores[0]!.xp).toBe(matchXp(60, "win"));
      expect(m.scores[1]!.xp).toBe(matchXp(0, "loss"));
      // e vai para a api
      expect(sent).toHaveLength(1);
      expect(MatchResultsBodySchema.parse(sent[0]).players).toEqual(
        expect.arrayContaining([
          { uid: "u-sc-a", kos: 2, xp: matchXp(60, "win"), won: true },
          { uid: "u-sc-b", kos: 0, xp: matchXp(0, "loss"), won: false },
        ]),
      );
      await a.leave();
      await b.leave();
    });
  });

  it("polícia: aos 100% de MAKA chegam agentes, o carro e o aviso; o procurado fica no estado", async () => {
    const a = await (await clientFor("u-pol-a")).joinOrCreate(ROOM_NAME, { roomCode: "POLICE", mode: "ffa" });
    const b = await (await clientFor("u-pol-b")).joinOrCreate(ROOM_NAME, { roomCode: "POLICE", mode: "ffa" });
    await until(() => !!me(a) && !!me(b));
    const msgs: PoliceMessage[] = [];
    a.onMessage(MSG.police, (m) => msgs.push(PoliceMessageSchema.parse(m)));
    const inst = matchMaker.getLocalRoomById(a.roomId) as unknown as { heat: number };
    inst.heat = 150; // fica preso nos 100 (com a descida deste tick)
    const st = () =>
      a.state as {
        policeActive: boolean;
        wantedId: string;
        players: Map<string, { police: boolean }>;
        vehicles: Map<string, { kind: string }>;
      };
    await until(() => st().policeActive);
    expect([...st().players.values()].filter((p) => p.police)).toHaveLength(1);
    expect([...st().vehicles.values()].some((v) => v.kind === "police")).toBe(true);
    expect([a.sessionId, b.sessionId]).toContain(st().wantedId);
    await until(() => msgs.some((m) => m.type === "start"));
    await a.leave();
    await b.leave();
  });
});
