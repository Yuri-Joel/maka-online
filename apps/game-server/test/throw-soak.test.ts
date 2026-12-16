import { afterEach, describe, expect, it, vi } from "vitest";
import { BAIRRO_MAP, MAX_LIVES, TICK_MS, type InputMessage } from "@maka/shared";
import { Player, WeaponDrop } from "../src/rooms/StreetState";
import { createArsenal, tickArsenal } from "../src/rooms/arsenal";
import { createProjectiles, tickProjectiles } from "../src/rooms/projectiles";
import { enqueueInput, newRuntime, tickWorld, type PlayerRuntime, type World } from "../src/rooms/sim";

/**
 * 6 bots a apanhar e atirar objectos durante 5 minutos de jogo no bairro (6000 ticks), como na sala.
 * Não pode haver posições inválidas, projécteis eternos nem objectos fora do mapa ou dentro de paredes.
 */
describe("6 bots a atirar durante 5 minutos", () => {
  afterEach(() => vi.restoreAllMocks());

  it("corre sem estragar o mundo", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    // o motor também usa Math.random (objectos, pontaria): com a mesma semente, o teste dá sempre o mesmo resultado
    vi.spyOn(Math, "random").mockImplementation(rnd);
    const players = new Map<string, Player>();
    const runtime = new Map<string, PlayerRuntime>();
    BAIRRO_MAP.spawnPoints.slice(0, 6).forEach((s, i) => {
      const p = new Player();
      Object.assign(p, { id: `b${i}`, name: `Bot${i}`, team: i % 2 ? "blue" : "red", x: s.x, z: s.z });
      players.set(p.id, p);
      runtime.set(p.id, newRuntime(`u${i}`));
    });
    const world: World = { players, runtime, nowMs: 0, events: [], map: BAIRRO_MAP, throws: [] };
    const drops = new Map<string, WeaponDrop>();
    const ars = createArsenal(BAIRRO_MAP, drops);
    const pj = createProjectiles();
    const count = { spawn: 0, hit: 0, blocked: 0, bounce: 0, land: 0 };
    const seq = new Map<string, number>();
    const charging = new Map<string, number>();
    let maxFlying = 0;

    for (let tick = 0; tick < 6000; tick++) {
      world.nowMs += TICK_MS;
      for (const [id, p] of players) {
        // ninguém fica fora: o teste é sobre os objectos, não sobre o fim da partida
        if (p.out || p.lives < 2) Object.assign(p, { out: false, lives: MAX_LIVES });
        const s = (seq.get(id) ?? 0) + 1;
        seq.set(id, s);
        const input: InputMessage = { seq: s, dx: 0, dz: 0, punch: false, grab: false, block: false, use: false, swap: false, drop: false, fire: false };
        const go = (x: number, z: number) => {
          const l = Math.hypot(x - p.x, z - p.z) || 1;
          input.dx = (x - p.x) / l;
          input.dz = (z - p.z) / l;
          return l;
        };
        const c = charging.get(id) ?? -1;
        let enemy: Player | null = null;
        let ed = Infinity;
        for (const q of players.values()) {
          if (q.team === p.team) continue;
          const d = Math.hypot(q.x - p.x, q.z - p.z);
          if (d < ed) {
            ed = d;
            enemy = q;
          }
        }
        if (c >= 0) {
          if (enemy) go(enemy.x, enemy.z);
          input.dx *= 0.05;
          input.dz *= 0.05;
          charging.set(id, c - 1);
          if (c === 0) input.throw = rnd();
        } else if (!p.weapon && !p.pocket) {
          let best: WeaponDrop | null = null;
          let bd = Infinity;
          for (const d of drops.values()) {
            const dd = Math.hypot(d.x - p.x, d.z - p.z);
            if (dd < bd) {
              bd = dd;
              best = d;
            }
          }
          if (best && go(best.x, best.z) < 1.2) input.use = true;
        } else if (enemy) {
          const d = go(enemy.x, enemy.z);
          if (d < 1.6) {
            input.punch = rnd() < 0.3;
            input.block = (p.weapon === "bidao" || p.weapon === "tabua") && rnd() < 0.3;
          } else if (d < 9 && rnd() < 0.15) charging.set(id, Math.floor(rnd() * 12));
        }
        enqueueInput(p, runtime.get(id)!, input);
      }
      tickWorld(world);
      tickProjectiles(world, pj, ars);
      tickArsenal(world, ars);
      for (const e of pj.events) count[e.type]++;
      pj.events.length = 0;
      world.events.length = 0;
      maxFlying = Math.max(maxFlying, pj.list.length);

      for (const p of players.values()) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.z)).toBe(true);
      }
      for (const pr of pj.list) expect(Number.isFinite(pr.x) && pr.left >= -1e-6).toBe(true);
    }

    const b = BAIRRO_MAP.bounds;
    for (const d of drops.values()) {
      expect(d.x >= b.minX && d.x <= b.maxX && d.z >= b.minZ && d.z <= b.maxZ, d.id).toBe(true);
      const inWall = BAIRRO_MAP.obstacles.some((o) => Math.abs(d.x - o.x) < o.width / 2 - 0.05 && Math.abs(d.z - o.z) < o.depth / 2 - 0.05);
      expect(inWall, `${d.id} dentro de uma parede`).toBe(false);
    }
    // houve luta a sério: muitos arremessos, acertos e quedas, e nenhum projéctil fica no ar
    expect(count.spawn).toBeGreaterThan(100);
    expect(count.hit).toBeGreaterThan(10);
    expect(count.spawn).toBe(count.hit + count.blocked + count.land + pj.list.length);
    expect(maxFlying).toBeLessThan(20);
    console.info(`[soak] ${JSON.stringify(count)}, no ar no máximo ${maxFlying}, objectos no chão ${drops.size}`);
  });
});

describe("atirar encostado a uma parede", () => {
  // um jogador encostado à casa atira contra ela: o objecto não pode ir parar dentro da casa
  // (o ponto de saída ficava dentro da parede e o bidão, ao ressaltar, entrava ainda mais)
  for (const kind of ["bidao", "pedra", "pau"] as const) {
    it(`${kind}: cai do lado de fora`, () => {
      const house = BAIRRO_MAP.obstacles.find((o) => o.id === "house-31")!;
      const players = new Map<string, Player>();
      const runtime = new Map<string, PlayerRuntime>();
      const p = new Player();
      // encostado à face norte (z máximo), a olhar para a casa (-z)
      Object.assign(p, { id: "a", name: "A", team: "red", x: house.x, z: house.z + house.depth / 2 + 0.36, dir: Math.PI });
      Object.assign(p, { weapon: kind, weaponUses: kind === "pedra" ? 0 : 3, weaponCount: 1 });
      players.set(p.id, p);
      runtime.set(p.id, newRuntime("u"));
      const world: World = { players, runtime, nowMs: 0, events: [], map: BAIRRO_MAP, throws: [] };
      const drops = new Map<string, WeaponDrop>();
      const ars = createArsenal(BAIRRO_MAP, drops);
      for (const id of [...drops.keys()]) drops.delete(id);
      const pj = createProjectiles();
      let seq = 0;
      for (let tick = 0; tick < 80; tick++) {
        world.nowMs += TICK_MS;
        const input: InputMessage = { seq: ++seq, dx: 0, dz: 0, punch: false, grab: false, block: false, use: false, swap: false, drop: false, fire: false };
        if (tick === 2) Object.assign(input, { throw: 1, aimDir: Math.PI });
        enqueueInput(p, runtime.get("a")!, input);
        tickWorld(world);
        tickProjectiles(world, pj, ars);
        world.events.length = 0;
      }
      const loose = [...drops.values()];
      expect(loose).toHaveLength(1);
      const d = loose[0]!;
      const inside = Math.abs(d.x - house.x) < house.width / 2 && Math.abs(d.z - house.z) < house.depth / 2;
      expect(inside, `${kind} em (${d.x.toFixed(2)}, ${d.z.toFixed(2)})`).toBe(false);
    });
  }
});
