/**
 * Carga por mapa (Ilha e Golf 2): 6 bots + figurantes + carros + polícia, MAKA a 100%, 3 minutos.
 * Tick < 10 ms; ninguém nasce/renasce nem é atirado por um carro para a estrada; ninguém passa o mar fundo.
 */
import { describe, expect, it } from "vitest";
import { HEAT_MAX, LANE_CLEARANCE, MAPS, TICK_MS, onRoad, type MapDef } from "@maka/shared";
import { MapSchema } from "@colyseus/schema";
import { Npc, Player, Vehicle, WeaponDrop } from "../src/rooms/StreetState";
import { addBot, createBots, tickBots } from "../src/rooms/bots";
import { createCrowd, tickCrowd } from "../src/rooms/crowd";
import { createAmbient, tickAmbient } from "../src/rooms/ambient";
import { tickGuns } from "../src/rooms/guns";
import { createArsenal, tickArsenal } from "../src/rooms/arsenal";
import { createPolice, tickPolice } from "../src/rooms/police";
import { createProjectiles, tickProjectiles } from "../src/rooms/projectiles";
import { creditKos, newRuntime, spawnFor, tickWorld, type PlayerRuntime, type World } from "../src/rooms/sim";

function seeded(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}

describe.each([["ilha"], ["golf2"]] as const)("mapa %s: carga 3 min", (id) => {
  it("6 bots + figurantes + carros + polícia a 100%: tick < 10 ms, ninguém na estrada nem no mar fundo", { timeout: 60_000 }, () => {
    const map: MapDef = MAPS[id];
    const players = new MapSchema<Player>();
    const runtime = new Map<string, PlayerRuntime>();
    const world: World = { players, runtime, nowMs: 0, events: [], map, throws: [], items: [], shots: [] };
    const vehicles = new MapSchema<Vehicle>();
    const npcs = new MapSchema<Npc>();
    const drops = new MapSchema<WeaponDrop>();
    const amb = createAmbient(map, npcs, vehicles, 0, 11, 0);
    const crowd = createCrowd(world, map, map.pedestrians, seeded(4));
    const bots = createBots("normal", seeded(5));
    const problems: string[] = [];
    // ruas com carros: as que têm uma faixa por dentro
    const carRoads = map.streets.filter((st) =>
      map.lanes.some((l) => Math.abs((l.from.z + l.to.z) / 2 - st.z) < st.depth / 2 && Math.abs((l.from.x + l.to.x) / 2 - st.x) < st.width / 2),
    );
    const onAsphalt = (p: Player) => carRoads.some((st) => Math.abs(p.x - st.x) < st.width / 2 && Math.abs(p.z - st.z) < st.depth / 2);
    /** nascer: longe da faixa (LANE_CLEARANCE); levantar-se / ser atirado por um carro: fora do asfalto */
    const roadCheck = (p: Player, why: string, strict = false) => {
      if (strict ? onRoad(p, map.lanes, LANE_CLEARANCE) : onAsphalt(p)) problems.push(`${p.id} ${why} na estrada (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
    };
    for (let i = 0; i < 6; i++) {
      const p = Object.assign(new Player(), { id: `b${i}`, name: `b${i}`, team: i < 3 ? "red" : "blue", bot: true });
      const rt = newRuntime("");
      players.set(p.id, p);
      runtime.set(p.id, rt);
      Object.assign(p, spawnFor(world, p, [...players.values()].filter((o) => o !== p)));
      roadCheck(p, "nasceu", true);
      addBot(bots, p.id, "", 0, 1);
      rt.infiniteLives = true; // 3 minutos sempre com 6 a lutar (renascem: verifica-se onde)
    }
    const ars = createArsenal(map, drops);
    const pj = createProjectiles();
    let heat = HEAT_MAX;
    const force = createPolice(seeded(7));
    const host = { players, vehicles, map, heat: () => heat, addHeat: (k: number) => (heat = Math.min(HEAT_MAX, heat + k)) };
    const times: number[] = [];
    const counts = { golpes: 0, carros: 0, renasceu: 0, presos: 0, policia: 0 };
    for (let t = 0; t < (3 * 60 * 1000) / TICK_MS; t++) {
      const t0 = performance.now();
      world.nowMs += TICK_MS;
      const pending = new Set([...runtime].filter(([, rt]) => rt.respawnPending).map(([pid]) => pid));
      tickBots(world, bots, drops);
      tickWorld(world);
      tickGuns(world, pj);
      tickProjectiles(world, pj, ars);
      tickArsenal(world, ars);
      tickAmbient(world, amb);
      heat = HEAT_MAX;
      tickCrowd(world, crowd, drops, heat, force.active);
      tickPolice(world, force, host);
      for (const m of force.messages) {
        if (m.type === "arrest") counts.presos++;
        if (m.type === "start") counts.policia++;
      }
      force.messages.length = 0;
      for (const ev of world.events) {
        counts.golpes++;
        const tgt = players.get(ev.targetId);
        if (ev.kind === "car" && tgt && !tgt.npc) {
          counts.carros++;
          roadCheck(tgt, "atropelado ficou");
        }
      }
      creditKos(world, world.events);
      world.events.length = 0;
      times.push(performance.now() - t0);
      for (const pid of pending) {
        const p = players.get(pid);
        if (p && !p.npc && !runtime.get(pid)?.respawnPending) {
          counts.renasceu++;
          roadCheck(p, "renasceu");
        }
      }
      for (const p of players.values()) {
        const b = map.bounds;
        if (p.z > b.maxZ || p.z < b.minZ || p.x > b.maxX || p.x < b.minX) problems.push(`${p.id} fora do mapa (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
      }
    }
    times.sort((a, b) => a - b);
    const p99 = times[Math.floor(times.length * 0.99)]!;
    console.info(
      `[${id}] ${times.length} ticks, ${JSON.stringify(counts)}, figurantes ${crowd.brains.size}, ` +
        `tick p50 ${times[times.length >> 1]!.toFixed(2)} ms, p99 ${p99.toFixed(2)} ms, máx ${times.at(-1)!.toFixed(2)} ms`,
    );
    expect(problems.slice(0, 10)).toEqual([]);
    expect(counts.golpes).toBeGreaterThan(0);
    expect(counts.policia).toBeGreaterThan(0);
    expect(p99).toBeLessThan(10);
  });
});
