import { describe, expect, it } from "vitest";
import { BAIRRO_MAP, BOT_RESPAWN_MS, TICK_MS } from "@maka/shared";
import { MapSchema } from "@colyseus/schema";
import { Player, WeaponDrop } from "../src/rooms/StreetState";
import { createArsenal, tickArsenal } from "../src/rooms/arsenal";
import { addBot, createBots, giveOrder, tickBots, type Bots } from "../src/rooms/bots";
import { createProjectiles, tickProjectiles } from "../src/rooms/projectiles";
import {
  allies,
  canHurt,
  creditKos,
  newRuntime,
  tickWorld,
  type PlayerRuntime,
  type World,
} from "../src/rooms/sim";

function seeded(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}

/** Mundo com dois líderes (humanos, aqui com inputs simples) e um esquadrão de `n` bots cada. */
function squadWorld(n: number, difficulty: "facil" | "normal" | "dificil" = "normal") {
  const players = new Map<string, Player>();
  const runtime = new Map<string, PlayerRuntime>();
  const world: World = { players, runtime, nowMs: 0, events: [], map: BAIRRO_MAP, throws: [] };
  const bots = createBots(difficulty, seeded(11));
  const leaders: Array<[string, "red" | "blue", { x: number; z: number }]> = [
    ["L-red", "red", { x: -10, z: 0 }],
    ["L-blue", "blue", { x: 10, z: 0 }],
  ];
  for (const [id, team, at] of leaders) {
    const p = new Player();
    Object.assign(p, { id, name: id, team, x: at.x, z: at.z });
    players.set(id, p);
    const rt = newRuntime(id);
    rt.infiniteLives = true;
    runtime.set(id, rt);
    for (let i = 0; i < n; i++) {
      const bid = `bot:${id}:${i}`;
      const b = new Player();
      Object.assign(b, { id: bid, name: bid, team, bot: true, leaderId: id, x: at.x - 1 - i * 0.3, z: at.z - 1 });
      players.set(bid, b);
      const brt = newRuntime("");
      brt.infiniteLives = true;
      brt.respawnDelayMs = BOT_RESPAWN_MS;
      brt.respawnNear = () => ({ x: players.get(id)!.x, z: players.get(id)!.z });
      runtime.set(bid, brt);
      addBot(bots, bid, id, i, n);
    }
  }
  return { world, players, runtime, bots };
}

describe("equipas e todos contra todos", () => {
  it("em todos contra todos ninguém é colega; o fogo amigo deixa magoar colegas", () => {
    const a = Object.assign(new Player(), { team: "red" });
    const b = Object.assign(new Player(), { team: "red" });
    const c = Object.assign(new Player(), { team: "blue" });
    expect(allies({}, a, b)).toBe(true);
    expect(allies({ ffa: true }, a, b)).toBe(false);
    expect(canHurt({}, a, b)).toBe(false);
    expect(canHurt({ friendlyFire: true }, a, b)).toBe(true);
    expect(canHurt({}, a, c)).toBe(true);
  });

  it("KOs: o inimigo que tirou a vida ganha um; carros e colegas não contam", () => {
    const players = new Map<string, Player>();
    for (const [id, team] of [["a", "red"], ["b", "blue"], ["c", "red"]] as const) {
      players.set(id, Object.assign(new Player(), { id, team }));
    }
    const ev = (attackerId: string, targetId: string, kind = "punch_l", lifeLost = true) => ({ attackerId, targetId, kind, lifeLost });
    const r = creditKos({ players }, [ev("a", "b"), ev("a", "c"), ev("car-1", "a", "car"), ev("b", "a", "punch_l", false)]);
    expect(players.get("a")!.kos).toBe(1);
    expect(players.get("b")!.downs).toBe(1);
    expect(players.get("c")!.downs).toBe(1); // fogo amigo: perde a vida, mas ninguém ganha o KO
    expect(players.get("a")!.downs).toBe(1); // atropelado
    expect(r.map((k) => k.attackerId)).toEqual(["a", null, null]);
    // em todos contra todos, a "colega" de cor também conta
    creditKos({ players, ffa: true }, [ev("a", "c")]);
    expect(players.get("a")!.kos).toBe(2);
  });
});

describe("bots dos esquadrões", () => {
  it("seguem o líder em formação quando não há inimigos perto", () => {
    const { world, bots } = squadWorld(3);
    // tira o esquadrão azul do caminho
    for (const [, p] of world.players) if (p.team === "blue") p.x = 40;
    const drops = new MapSchema<WeaponDrop>();
    // o líder anda 6 m para a frente (praça aberta); o esquadrão vai atrás
    const leader = world.players.get("L-red")!;
    leader.x = -4;
    leader.z = 4;
    for (let t = 0; t < 160; t++) {
      world.nowMs += TICK_MS;
      tickBots(world, bots, drops);
      tickWorld(world);
    }
    for (let i = 0; i < 3; i++) {
      const b = world.players.get(`bot:L-red:${i}`)!;
      expect(Math.hypot(b.x - leader.x, b.z - leader.z)).toBeLessThan(4);
    }
  });

  it("'Ataca' vai ao inimigo para onde o líder olha", () => {
    const { world, bots } = squadWorld(2);
    const drops = new MapSchema<WeaponDrop>();
    const leader = world.players.get("L-red")!;
    const blue = world.players.get("L-blue")!;
    // o líder azul longe (fora dos 8 m), à frente do líder vermelho; o resto do azul noutro lado
    Object.assign(leader, { x: -20, z: 0, dir: Math.PI / 2 });
    Object.assign(blue, { x: -6, z: 0 });
    for (const [, p] of world.players) if (p.team === "blue" && p !== blue) Object.assign(p, { x: 40, z: 30 });
    for (const [, p] of world.players) if (p.leaderId === "L-red") Object.assign(p, { x: -21, z: -1 });
    giveOrder(world, bots, "L-red", "attack");
    const bot = world.players.get("bot:L-red:0")!;
    const d0 = Math.hypot(bot.x - blue.x, bot.z - blue.z);
    for (let t = 0; t < 60; t++) {
      world.nowMs += TICK_MS;
      tickBots(world, bots, drops);
      tickWorld(world);
    }
    expect(Math.hypot(bot.x - blue.x, bot.z - blue.z)).toBeLessThan(d0 - 5);
  });

  it("um bot KO volta 10 s depois, ao pé do líder", () => {
    const { world, runtime } = squadWorld(1);
    const bot = world.players.get("bot:L-red:0")!;
    const rt = runtime.get("bot:L-red:0")!;
    world.events.length = 0;
    // perde a vida longe do líder
    Object.assign(bot, { x: 20, z: 20, hp: 1 });
    rt.respawnPending = false;
    const leader = world.players.get("L-red")!;
    // aplica o dano como num golpe
    return import("../src/rooms/sim").then(({ applyDamage }) => {
      const r = applyDamage(bot, rt, 50, world.nowMs);
      expect(r.lifeLost).toBe(true);
      expect(bot.out).toBe(false); // esquadrões: vidas sem fim
      world.nowMs += BOT_RESPAWN_MS - 100;
      tickWorld(world);
      expect(Math.hypot(bot.x - 20, bot.z - 20)).toBeLessThan(0.5); // ainda no chão
      world.nowMs += 200;
      tickWorld(world);
      expect(Math.hypot(bot.x - leader.x, bot.z - leader.z)).toBeLessThan(3);
    });
  });

  it("5 contra 5 com líderes bot durante 5 minutos: sem erros, KOs dos dois lados e ticks rápidos", () => {
    const { world, bots } = squadWorld(5, "dificil");
    // os dois líderes são líderes bot (como quando o adversário não aparece): caçam o inimigo mais perto
    addBot(bots, "L-red", "", 0, 1);
    addBot(bots, "L-blue", "", 0, 1);
    const drops = new MapSchema<WeaponDrop>();
    const ars = createArsenal(BAIRRO_MAP, drops);
    const pj = createProjectiles();
    const times: number[] = [];
    let kos = 0;
    for (let tick = 0; tick < 6000; tick++) {
      world.nowMs += TICK_MS;
      const t0 = performance.now();
      tickBots(world, bots, drops);
      tickWorld(world);
      tickProjectiles(world, pj, ars);
      tickArsenal(world, ars);
      kos += creditKos(world, world.events).filter((k) => k.attackerId).length;
      world.events.length = 0;
      pj.events.length = 0;
      times.push(performance.now() - t0);
      for (const [, p] of world.players) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.z)).toBe(true);
        expect(p.out).toBe(false);
      }
    }
    const team = (t: "red" | "blue") => [...world.players].map(([, p]) => p).filter((p) => p.team === t).reduce((n, p) => n + p.kos, 0);
    times.sort((a, b) => a - b);
    const p99 = times[Math.floor(times.length * 0.99)]!;
    expect(team("red")).toBeGreaterThan(0);
    expect(team("blue")).toBeGreaterThan(0);
    console.info(`[esquadrões] KOs ${kos} (vermelho ${team("red")}, azul ${team("blue")}), tick p99 ${p99.toFixed(2)} ms, máx ${times.at(-1)!.toFixed(2)} ms`);
    expect(p99).toBeLessThan(10);
  });
});
