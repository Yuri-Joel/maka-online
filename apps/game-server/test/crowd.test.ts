import { describe, expect, it } from "vitest";
import {
  BAIRRO_MAP,
  HEAT_DECAY_PER_S,
  HEAT_MAX,
  HEAT_PER_HIT,
  MAX_FIGHTING_NPCS_LOW,
  NPC_GETUP_MS,
  NPC_HP,
  NPC_HIT_HEAT,
  NPC_KO_HEAT,
  TICK_MS,
  XP_NPC_KO,
} from "@maka/shared";
import { MapSchema } from "@colyseus/schema";
import { Player, Vehicle, WeaponDrop } from "../src/rooms/StreetState";
import { addBot, createBots, tickBots } from "../src/rooms/bots";
import { createCrowd, tickCrowd } from "../src/rooms/crowd";
import { tickGuns } from "../src/rooms/guns";
import { createArsenal, tickArsenal } from "../src/rooms/arsenal";
import { createPolice, tickPolice } from "../src/rooms/police";
import { createProjectiles, tickProjectiles } from "../src/rooms/projectiles";
import { applyDamage, creditKos, newRuntime, tickWorld, type PlayerRuntime, type World } from "../src/rooms/sim";

function seeded(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}

function setup(npcs: number) {
  const players = new MapSchema<Player>();
  const runtime = new Map<string, PlayerRuntime>();
  const world: World = { players, runtime, nowMs: 0, events: [], map: BAIRRO_MAP, throws: [], items: [], shots: [] };
  const crowd = createCrowd(world, BAIRRO_MAP, npcs, seeded(4));
  const drops = new MapSchema<WeaponDrop>();
  return { players, runtime, world, crowd, drops };
}

const npcList = (players: Map<string, Player>) => [...players.values()].filter((p) => p.npc);

describe("figurantes", () => {
  it("são neutros, têm 40 de vida; KO dá 2 XP e levantam-se 15 s depois onde caíram, a fugir", () => {
    const s = setup(3);
    const n = npcList(s.players)[0]!;
    expect(n.hp).toBe(NPC_HP);
    const a = Object.assign(new Player(), { id: "a", name: "a", team: "red", x: n.x + 5, z: n.z });
    s.players.set("a", a);
    s.runtime.set("a", newRuntime("u"));
    const rt = s.runtime.get(n.id)!;
    const res = applyDamage(n, rt, 50, s.world.nowMs);
    expect(res).toEqual({ lifeLost: true, eliminated: false });
    s.world.events.push({ attackerId: "a", targetId: n.id, kind: "punch_l", damage: 50, blocked: false, ...res, x: n.x, z: n.z });
    creditKos(s.world, s.world.events);
    expect(a.matchXp).toBe(XP_NPC_KO);
    expect(a.kos).toBe(0);
    const at = { x: n.x, z: n.z };
    tickCrowd(s.world, s.crowd, s.drops, 0, false);
    s.world.events.length = 0;
    for (let t = 0; t < NPC_GETUP_MS / TICK_MS + 10; t++) {
      s.world.nowMs += TICK_MS;
      tickWorld(s.world);
      if (t === 0) expect(n.anim).toBe("down");
    }
    expect(n.out).toBe(false);
    expect(n.hp).toBe(NPC_HP);
    // levanta-se onde caiu (e depois foge)
    expect(Math.hypot(n.x - at.x, n.z - at.z)).toBeLessThan(3);
    expect(NPC_HIT_HEAT).toBeLessThan(HEAT_PER_HIT);
    expect(NPC_KO_HEAT).toBe(4);
  });

  it("aos 100% escolhem papéis (com gráficos baixos, no máximo 8 a lutar); acalmam abaixo de 40 sem polícia", () => {
    const s = setup(15);
    s.crowd.lowQuality = true;
    tickCrowd(s.world, s.crowd, s.drops, HEAT_MAX, false);
    const roles = npcList(s.players).map((n) => n.npcRole);
    expect(roles.every((r) => r === "brawler" || r === "runner" || r === "thrower")).toBe(true);
    expect(roles.filter((r) => r !== "runner").length).toBeLessThanOrEqual(MAX_FIGHTING_NPCS_LOW);
    tickCrowd(s.world, s.crowd, s.drops, 60, true);
    expect(s.crowd.chaos).toBe(true);
    tickCrowd(s.world, s.crowd, s.drops, 30, false);
    expect(npcList(s.players).every((n) => n.npcRole === "calm")).toBe(true);
  });

  it("o brigão ataca quem estiver perto", () => {
    const s = setup(1);
    const n = npcList(s.players)[0]!;
    n.npcRole = "brawler";
    s.crowd.chaos = true;
    const v = Object.assign(new Player(), { id: "v", name: "v", team: "red", x: n.x + 3, z: n.z });
    s.players.set("v", v);
    s.runtime.set("v", newRuntime("u"));
    for (let t = 0; t < 80; t++) {
      s.world.nowMs += TICK_MS;
      tickCrowd(s.world, s.crowd, s.drops, HEAT_MAX, false);
      tickWorld(s.world);
      s.world.events.length = 0;
    }
    expect(v.hp).toBeLessThan(100);
  });

  it("carga: 6 bots + 15 figurantes a 100% de MAKA durante 3 minutos, com a polícia: tick < 10 ms", () => {
    const s = setup(15);
    const vehicles = new Map<string, Vehicle>();
    const bots = createBots("normal", seeded(5));
    for (let i = 0; i < 6; i++) {
      const team = i < 3 ? "red" : "blue";
      const p = Object.assign(new Player(), { id: `b${i}`, name: `b${i}`, team, bot: true, x: (i < 3 ? -8 : 8) + (i % 3), z: i % 3 });
      s.players.set(p.id, p);
      s.runtime.set(p.id, newRuntime(""));
      addBot(bots, p.id, "", 0, 1);
    }
    const ars = createArsenal(BAIRRO_MAP, s.drops);
    const pj = createProjectiles();
    let heat = HEAT_MAX;
    const force = createPolice(seeded(7));
    const host = { players: s.players, vehicles, map: BAIRRO_MAP, heat: () => heat, addHeat: (k: number) => (heat = Math.min(HEAT_MAX, heat + k)) };
    const times: number[] = [];
    let npcAttacks = 0;
    let npcThrows = 0;
    let npcArrests = 0;
    for (let t = 0; t < (3 * 60 * 1000) / TICK_MS; t++) {
      const t0 = performance.now();
      s.world.nowMs += TICK_MS;
      tickBots(s.world, bots, s.drops);
      tickWorld(s.world);
      for (const th of s.world.throws ?? []) if (s.players.get(th.playerId)?.npc) npcThrows++;
      tickGuns(s.world, pj);
      tickProjectiles(s.world, pj, ars);
      tickArsenal(s.world, ars);
      for (const ev of s.world.events) if (s.players.get(ev.attackerId)?.npc) npcAttacks++;
      // MAKA preso nos 100% (o teste pede isso), a polícia trata do resto
      heat = HEAT_MAX - HEAT_DECAY_PER_S * 0;
      tickCrowd(s.world, s.crowd, s.drops, heat, force.active);
      tickPolice(s.world, force, host);
      for (const m of force.messages) if (m.type === "arrest" && m.targetId?.startsWith("npc:")) npcArrests++;
      force.messages.length = 0;
      creditKos(s.world, s.world.events);
      s.world.events.length = 0;
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const p99 = times[Math.floor(times.length * 0.99)]!;
    console.info(
      `[multidão] ${times.length} ticks, golpes de figurantes ${npcAttacks}, arremessos ${npcThrows}, figurantes presos ${npcArrests}, ` +
        `tick p50 ${times[times.length >> 1]!.toFixed(2)} ms, p99 ${p99.toFixed(2)} ms, máx ${times.at(-1)!.toFixed(2)} ms`,
    );
    expect(npcAttacks).toBeGreaterThan(0);
    expect(p99).toBeLessThan(10);
  });
});
