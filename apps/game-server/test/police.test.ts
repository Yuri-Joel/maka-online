import { describe, expect, it } from "vitest";
import {
  ARREST_MS,
  BAIRRO_MAP,
  FILA_MAP,
  HEAT_DECAY_PER_S,
  HEAT_MAX,
  HEAT_PER_HIT,
  POLICE_KO_HEAT,
  POLICE_MAX,
  POLICE_REINFORCE_MS,
  POLICE_DOWN_REMOVE_MS,
  POLICE_MIN_EVENT_MS,
  TICK_MS,
  XP_POLICE_KO,
  policeLimit,
  type MapDef,
  type PoliceMessage,
} from "@maka/shared";
import { MapSchema } from "@colyseus/schema";
import { Player, Vehicle, WeaponDrop } from "../src/rooms/StreetState";
import { addBot, createBots, tickBots } from "../src/rooms/bots";
import { createPolice, tickPolice, type PoliceForce } from "../src/rooms/police";
import { creditKos, newRuntime, teamStanding, tickWorld, type PlayerRuntime, type World } from "../src/rooms/sim";

function seeded(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}

/** Mundo com `n` lutadores e a polícia; heat controlado pelo teste. */
function setup(n: number, map: MapDef = BAIRRO_MAP, at = (i: number) => ({ x: -6 + (i % 6) * 2.5, z: 2 + Math.floor(i / 6) * 2.5 })) {
  const players = new Map<string, Player>();
  const runtime = new Map<string, PlayerRuntime>();
  const vehicles = new Map<string, Vehicle>();
  const world: World = { players, runtime, nowMs: 0, events: [], map, throws: [] };
  for (let i = 0; i < n; i++) {
    const p = Object.assign(new Player(), { id: `p${i}`, name: `p${i}`, team: i % 2 ? "blue" : "red", ...at(i) });
    players.set(p.id, p);
    runtime.set(p.id, newRuntime(`u${i}`));
  }
  const force = createPolice(seeded(3));
  let heat = 0;
  const messages: PoliceMessage[] = [];
  const host = {
    players,
    vehicles,
    map,
    heat: () => heat,
    addHeat: (k: number) => (heat = Math.min(HEAT_MAX, heat + k)),
  };
  const tick = (extra?: () => void) => {
    world.nowMs += TICK_MS;
    extra?.();
    tickWorld(world);
    tickPolice(world, force, host);
    creditKos(world, world.events);
    messages.push(...force.messages);
    force.messages.length = 0;
    world.events.length = 0;
  };
  const officers = () => [...players.values()].filter((p) => p.police);
  return { world, players, runtime, vehicles, force, host, tick, officers, messages, setHeat: (h: number) => (heat = h), heat: () => heat };
}

describe("polícia", () => {
  it("só chega aos 100%: 1 agente por cada 2 lutadores, carro com sirene perto do procurado", () => {
    const s = setup(6);
    s.setHeat(99);
    for (let t = 0; t < 5; t++) s.tick();
    expect(s.officers()).toHaveLength(0);
    s.setHeat(100);
    s.tick();
    expect(s.officers()).toHaveLength(policeLimit(6));
    expect(s.force.active).toBe(true);
    expect([...s.vehicles.values()].map((v) => v.kind)).toEqual(["police"]);
    expect(s.messages.find((m) => m.type === "start")).toMatchObject({ count: 3 });
  });

  it("nunca mais de 5 agentes, nem com reforços", () => {
    const s = setup(12);
    s.setHeat(100);
    s.tick();
    expect(s.officers()).toHaveLength(POLICE_MAX);
    // derruba dois agentes: há reforços, mas o total vivo nunca passa do limite
    for (const o of s.officers().slice(0, 2)) {
      o.hp = 1;
      s.world.events.push({ attackerId: "p0", targetId: o.id, kind: "punch_l", damage: 1, blocked: false, lifeLost: true, eliminated: true, x: o.x, z: o.z });
      o.out = true;
    }
    s.tick();
    expect(s.heat()).toBe(HEAT_MAX); // KO de agente: +MAKA (já estava no máximo)
    expect(s.players.get("p0")!.matchXp).toBe(2 * XP_POLICE_KO);
    for (let t = 0; t < (POLICE_REINFORCE_MS + POLICE_DOWN_REMOVE_MS) / TICK_MS + 5; t++) {
      s.setHeat(100);
      s.tick();
      expect(s.officers().filter((o) => !o.out).length).toBeLessThanOrEqual(POLICE_MAX);
    }
    expect(s.messages.filter((m) => m.type === "reinforce")).toHaveLength(2);
    expect(s.officers().filter((o) => !o.out)).toHaveLength(POLICE_MAX);
  });

  it("o procurado é quem mais bateu; os agentes vão atrás dele", () => {
    const s = setup(4, FILA_MAP, (i) => ({ x: -8 + i * 5, z: 0 }));
    // p3 bateu três vezes
    for (let k = 0; k < 3; k++)
      s.world.events.push({ attackerId: "p3", targetId: "p2", kind: "punch_l", damage: 7, blocked: false, lifeLost: false, eliminated: false, x: 0, z: 0 });
    s.setHeat(100);
    s.tick();
    expect(s.force.wantedId).toBe("p3");
    // o agente começa longe (do outro lado) e vai direito ao procurado, não aos outros
    const target = s.players.get("p3")!;
    const cop = s.officers()[0]!;
    Object.assign(cop, { x: -12, z: 0 });
    for (let t = 0; t < 40; t++) s.tick();
    expect([...s.force.officers.values()][0]!.targetId).toBe("p3");
    expect(Math.hypot(cop.x - target.x, cop.z - target.z)).toBeLessThan(Math.hypot(-12 - target.x, 0 - target.z) - 5);
  });

  it("prende ao fim de 2 s quem está no chão; um golpe no agente solta-o", () => {
    const s = setup(2, FILA_MAP, (i) => ({ x: i * 10, z: 0 }));
    s.setHeat(100);
    s.tick();
    const cop = s.officers()[0]!;
    const victim = s.players.get("p0")!;
    const vrt = s.runtime.get("p0")!;
    // a vítima está no chão ao lado do agente
    Object.assign(cop, { x: victim.x, z: victim.z + 1, dir: Math.PI });
    vrt.downUntil = s.world.nowMs + 5000;
    vrt.respawnPending = true;
    for (let t = 0; t < 6 && !s.messages.some((m) => m.type === "hold"); t++) s.tick();
    expect(s.messages.some((m) => m.type === "hold" && m.targetId === "p0")).toBe(true);
    // um colega acerta no agente: larga
    s.runtime.get(cop.id)!.stunnedUntil = s.world.nowMs + 300;
    s.tick();
    for (let t = 0; t < 8; t++) s.tick();
    expect(victim.arrested).toBe(false);
    // agora sem interrupções: preso ao fim de ARREST_MS
    vrt.downUntil = s.world.nowMs + 5000;
    for (let t = 0; t < (ARREST_MS + 600) / TICK_MS; t++) {
      Object.assign(cop, { x: victim.x, z: victim.z + 1 });
      s.tick();
    }
    expect(victim.arrested).toBe(true);
    expect(victim.out).toBe(true);
    expect(s.messages.some((m) => m.type === "arrest" && m.targetId === "p0")).toBe(true);
  });

  it("vai-se embora quando a confusão acalma (depois de 30 s)", () => {
    const s = setup(2, FILA_MAP, (i) => ({ x: -12 + i * 24, z: 8 }));
    s.setHeat(100);
    s.tick();
    s.setHeat(5);
    // salta para 1 s antes do mínimo de 30 s
    s.force.startedAt = s.world.nowMs - (POLICE_MIN_EVENT_MS - 1000);
    for (let t = 0; t < 600 / TICK_MS; t++) s.tick();
    expect(s.force.active).toBe(true);
    for (let t = 0; t < 600 / TICK_MS; t++) s.tick();
    expect(s.force.active).toBe(false);
    expect(s.officers()).toHaveLength(0);
    expect(s.vehicles.size).toBe(0);
    expect(s.messages.at(-1)?.type).toBe("leave");
  });

  it("3 contra 3 com bots e polícia durante 5 minutos: sem erros, prende gente e ticks rápidos", () => {
    const players = new Map<string, Player>();
    const runtime = new Map<string, PlayerRuntime>();
    const vehicles = new Map<string, Vehicle>();
    const world: World = { players, runtime, nowMs: 0, events: [], map: BAIRRO_MAP, throws: [] };
    const bots = createBots("normal", seeded(7));
    for (let i = 0; i < 6; i++) {
      const team = i < 3 ? "red" : "blue";
      const p = Object.assign(new Player(), { id: `b${i}`, name: `b${i}`, team, bot: true, x: (i < 3 ? -8 : 8) + (i % 3), z: i % 3 });
      players.set(p.id, p);
      runtime.set(p.id, newRuntime(""));
      addBot(bots, p.id, "", 0, 1); // sem líder: caçam o inimigo mais perto
    }
    let heat = 0;
    let force: PoliceForce = createPolice(seeded(9));
    let rounds = 1;
    const host = { players, vehicles, map: BAIRRO_MAP, heat: () => heat, addHeat: (k: number) => (heat = Math.min(HEAT_MAX, heat + k)) };
    const drops = new MapSchema<WeaponDrop>();
    const counts = { start: 0, arrest: 0, ko: 0 };
    const times: number[] = [];
    for (let t = 0; t < (5 * 60 * 1000) / TICK_MS; t++) {
      const t0 = performance.now();
      world.nowMs += TICK_MS;
      tickBots(world, bots, drops);
      tickWorld(world);
      let hits = 0;
      for (const ev of world.events) if (ev.kind !== "car" && !players.get(ev.attackerId)?.police) hits++;
      heat = Math.max(0, Math.min(HEAT_MAX, heat + hits * HEAT_PER_HIT - HEAT_DECAY_PER_S * (TICK_MS / 1000)));
      tickPolice(world, force, host);
      creditKos(world, world.events);
      for (const m of force.messages) if (m.type in counts) counts[m.type as keyof typeof counts]++;
      force.messages.length = 0;
      world.events.length = 0;
      times.push(performance.now() - t0);
      const s = teamStanding([...players.values()].filter((p) => !p.police));
      if (s.red.alive === 0 || s.blue.alive === 0) {
        // partida nova (como o "Novo jogo"): todos de volta, sem polícia
        rounds++;
        for (const [id, p] of players) {
          if (p.police) {
            players.delete(id);
            runtime.delete(id);
            continue;
          }
          Object.assign(p, { out: false, arrested: false, lives: 3, hp: 100, streak: 0 });
          runtime.set(id, newRuntime(""));
        }
        vehicles.clear();
        force = createPolice(seeded(9 + rounds));
        heat = 0;
      }
    }
    times.sort((a, b) => a - b);
    const p99 = times[Math.floor(times.length * 0.99)]!;
    console.info(
      `[polícia] ${times.length} ticks (${rounds} partidas), chegadas ${counts.start}, presos ${counts.arrest}, agentes KO ${counts.ko}, ` +
        `tick p99 ${p99.toFixed(2)} ms, máx ${times.at(-1)!.toFixed(2)} ms`,
    );
    expect(times).toHaveLength((5 * 60 * 1000) / TICK_MS);
    expect(counts.start).toBeGreaterThan(0);
    expect(counts.arrest).toBeGreaterThan(0);
    expect(p99).toBeLessThan(10);
  });
});
