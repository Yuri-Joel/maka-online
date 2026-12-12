import { describe, expect, it } from "vitest";
import {
  BALL_RESET_IDLE_MS,
  GOLF2_LAYOUT,
  GOLF2_MAP,
  ILHA_LAYOUT,
  ILHA_MAP,
  FILA_MAP,
  ITEMS,
  MAPS,
  MAP_REGISTRY,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  TICK_DT,
  assertMapsValid,
  chooseSpawn,
  mapProblems,
  newBall,
  stepBall,
  stepMovement,
  terrainSpeedFactor,
  type MapDef,
  type Point,
} from "../src";

// ── grelha dos colisores e caminhos (BFS) ────────────────────────────────

const CELL = 0.25;
interface Grid {
  map: MapDef;
  nx: number;
  nz: number;
  free: Uint8Array;
}

function grid(map: MapDef): Grid {
  const b = map.bounds;
  const nx = Math.floor((b.maxX - b.minX) / CELL);
  const nz = Math.floor((b.maxZ - b.minZ) / CELL);
  const free = new Uint8Array(nx * nz);
  const pad = PLAYER_RADIUS + 0.05;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const x = b.minX + (i + 0.5) * CELL;
      const z = b.minZ + (j + 0.5) * CELL;
      const inB = x > b.minX + pad && x < b.maxX - pad && z > b.minZ + pad && z < b.maxZ - pad;
      const hit = map.obstacles.some((o) => Math.abs(x - o.x) < o.width / 2 + pad && Math.abs(z - o.z) < o.depth / 2 + pad);
      free[i * nz + j] = inB && !hit ? 1 : 0;
    }
  return { map, nx, nz, free };
}

const cellOf = (g: Grid, p: Point) => ({
  i: Math.min(g.nx - 1, Math.max(0, Math.floor((p.x - g.map.bounds.minX) / CELL))),
  j: Math.min(g.nz - 1, Math.max(0, Math.floor((p.z - g.map.bounds.minZ) / CELL))),
});
const centre = (g: Grid, k: number): Point => ({
  x: g.map.bounds.minX + (Math.floor(k / g.nz) + 0.5) * CELL,
  z: g.map.bounds.minZ + ((k % g.nz) + 0.5) * CELL,
});

/** A célula livre mais perto de p (os pontos podem estar a menos de uma célula de uma parede). */
function nearestFree(g: Grid, p: Point): number {
  const c = cellOf(g, p);
  for (let r = 0; r < 6; r++)
    for (let di = -r; di <= r; di++)
      for (let dj = -r; dj <= r; dj++) {
        const i = c.i + di;
        const j = c.j + dj;
        if (i >= 0 && j >= 0 && i < g.nx && j < g.nz && g.free[i * g.nz + j]) return i * g.nz + j;
      }
  return -1;
}

/** BFS de 8 vizinhos (as diagonais só se os dois lados estiverem livres). Devolve o pai de cada célula. */
function bfs(g: Grid, start: number): Int32Array {
  const prev = new Int32Array(g.nx * g.nz).fill(-2);
  prev[start] = -1;
  const q = [start];
  for (let h = 0; h < q.length; h++) {
    const k = q[h]!;
    const i = Math.floor(k / g.nz);
    const j = k % g.nz;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const ii = i + di;
      const jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= g.nx || jj >= g.nz) continue;
      const kk = ii * g.nz + jj;
      if (!g.free[kk] || prev[kk] !== -2) continue;
      if (di && dj && (!g.free[(i + di) * g.nz + j] || !g.free[i * g.nz + j + dj])) continue;
      prev[kk] = k;
      q.push(kk);
    }
  }
  return prev;
}

/** Anda de verdade (stepMovement, com o terreno) pelos pontos do caminho; devolve onde ficou. */
function walk(map: MapDef, from: Point, path: Point[]): Point {
  let p = { ...from };
  let w = 0;
  const maxTicks = path.length * 4 + 400;
  for (let t = 0; t < maxTicks && w < path.length; t++) {
    const target = path[w]!;
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.12) {
      w++;
      continue;
    }
    p = stepMovement(p, dx / d, dz / d, {
      dt: TICK_DT,
      speed: PLAYER_SPEED * terrainSpeedFactor(map, p.x, p.z),
      obstacles: map.obstacles,
      bounds: map.bounds,
    });
  }
  return p;
}

function targetsOf(map: MapDef): Array<{ label: string; p: Point }> {
  const out: Array<{ label: string; p: Point }> = [];
  for (const w of map.weaponSpawns ?? []) out.push({ label: `objecto ${w.id}`, p: w });
  const z = map.spawnZones;
  if (z) for (const k of ["red", "blue", "ffa"] as const) z[k].forEach((p, i) => out.push({ label: `nascimento ${k}${i}`, p }));
  else map.spawnPoints.forEach((p, i) => out.push({ label: `nascimento ${i}`, p }));
  for (const h of map.hideSpots ?? []) out.push({ label: `esconderijo ${h.id}`, p: h });
  return out;
}

describe("mapas: registo e validação", () => {
  it("todos os mapas passam o schema e as regras do desenho", () => {
    for (const m of Object.values(MAPS)) expect(mapProblems(m), m.id).toEqual([]);
    expect(() => assertMapsValid()).not.toThrow();
    expect(MAP_REGISTRY.map((e) => e.id)).toEqual(["bairro", "ilha", "golf2"]);
    // a arena dos testes (antiga fila da água) continua válida, mas não é jogável
    expect(mapProblems(FILA_MAP)).toEqual([]);
    expect(MAP_REGISTRY.some((e) => e.layout === FILA_MAP)).toBe(false);
  });

  it("apanha um mapa com um objecto dentro de uma casa e um nascimento na estrada", () => {
    const bad: MapDef = {
      ...ILHA_MAP,
      weaponSpawns: [{ id: "x", kind: "pau", x: -29, z: -14.8 }],
      spawnZones: { ...ILHA_MAP.spawnZones!, red: [{ x: 0, z: 1.3 }] },
    };
    const p = mapProblems(bad);
    expect(p.some((s) => s.includes("dentro de house-n1"))).toBe(true);
    expect(p.some((s) => s.includes("na estrada"))).toBe(true);
  });

  it("terreno: água rasa da Ilha a 60%, valas do Golf 2 a 70%, passagens a 100%", () => {
    expect(terrainSpeedFactor(ILHA_MAP, 5, 12.5)).toBe(0.6);
    expect(terrainSpeedFactor(ILHA_MAP, 5, 8)).toBe(1);
    expect(terrainSpeedFactor(GOLF2_MAP, 7, -8.3)).toBe(0.7);
    expect(terrainSpeedFactor(GOLF2_MAP, 0, -8.3)).toBe(1);
    expect(terrainSpeedFactor(GOLF2_MAP, 7, -5)).toBe(1);
    // o mar fundo é o limite: ninguém passa de maxZ
    const p = stepMovement({ x: 0, z: 14.3 }, 0, 1, { dt: 1, obstacles: ILHA_MAP.obstacles, bounds: ILHA_MAP.bounds });
    expect(p.z).toBeLessThanOrEqual(ILHA_MAP.bounds.maxZ - PLAYER_RADIUS + 1e-9);
  });

  it("objectos novos: remo = pau; bloco pesado (18 de dano, 5 m, lento, empurra muito)", () => {
    const { kind: _a, label: _b, ...remo } = ITEMS.remo;
    const { kind: _c, label: _d, ...pau } = ITEMS.pau;
    expect(remo).toEqual(pau);
    expect(ITEMS.bloco.thrown.damage).toBe(18);
    expect(ITEMS.bloco.thrown.range).toBe(5);
    expect(ITEMS.bloco.thrown.speed).toBeLessThanOrEqual(ITEMS.tabua.thrown.speed);
    expect(ITEMS.bloco.thrown.knockback).toBeGreaterThan(ITEMS.catana.thrown.knockback);
  });

  it("nascer: usa as zonas do mapa (equipas no seu lado, todos contra todos nas zonas)", () => {
    for (const map of [ILHA_MAP, GOLF2_MAP]) {
      const red = chooseSpawn({ map, layout: "side", team: "red", others: [] });
      expect(map.spawnZones!.red.some((p) => p.x === red.x && p.z === red.z)).toBe(true);
      const ffa = chooseSpawn({ map, layout: "spread", team: "red", others: [] });
      const all = [...map.spawnZones!.ffa, ...map.spawnZones!.red, ...map.spawnZones!.blue];
      expect(all.some((p) => p.x === ffa.x && p.z === ffa.z)).toBe(true);
    }
  });
});

describe.each([
  ["ilha", ILHA_MAP],
  ["golf2", GOLF2_MAP],
  ["bairro", MAPS.bairro],
] as const)("mapa %s: tudo se alcança a pé", (id, map) => {
  const g = grid(map);
  const startPt = map.spawnZones?.red[0] ?? map.spawnPoints[0]!;
  const start = nearestFree(g, startPt);
  const prev = bfs(g, start);

  it("um jogador guiado chega a cada objecto, zona de nascimento e esconderijo", () => {
    const fails: string[] = [];
    for (const { label, p } of targetsOf(map)) {
      const goal = nearestFree(g, p);
      if (goal < 0 || prev[goal] === -2) {
        fails.push(`${label}: sem caminho`);
        continue;
      }
      const path: Point[] = [];
      for (let k = goal; k !== -1; k = prev[k]!) path.push(centre(g, k));
      path.reverse();
      const end = walk(map, centre(g, start), [...path, p]);
      const d = Math.hypot(end.x - p.x, end.z - p.z);
      if (d > 0.5) fails.push(`${label}: ficou a ${d.toFixed(2)} m`);
    }
    expect(fails, id).toEqual([]);
  });

  if (id === "ilha" || id === "golf2") {
    it("sem zonas fechadas (todo o chão livre liga ao resto)", () => {
      let free = 0;
      let reached = 0;
      for (let k = 0; k < g.free.length; k++) {
        if (!g.free[k]) continue;
        free++;
        if (prev[k] !== -2) reached++;
      }
      expect(free - reached, `${free - reached} células fechadas`).toBe(0);
    });

    it("becos: onde se passa, pelo menos 1,5 m entre paredes", () => {
      const cols = map.obstacles;
      const narrow: string[] = [];
      for (let i = 0; i < cols.length; i++)
        for (let j = i + 1; j < cols.length; j++) {
          const a = cols[i]!;
          const c = cols[j]!;
          const gx = Math.abs(a.x - c.x) - a.width / 2 - c.width / 2;
          const gz = Math.abs(a.z - c.z) - a.depth / 2 - c.depth / 2;
          // só conta se um jogador lá cabe (≥ 0,7 m): frestas mais estreitas são parede
          const gap = gz < 0 ? gx : gx < 0 ? gz : -1;
          if (gap >= PLAYER_RADIUS * 2 && gap < 1.5) narrow.push(`${a.id} ↔ ${c.id}: ${gap.toFixed(2)} m`);
        }
      expect(narrow).toEqual([]);
    });
  }
});

describe("bola do Golf 2", () => {
  const def = GOLF2_LAYOUT.ball;
  const run = (ball: ReturnType<typeof newBall>, s: number, kickers: Point[] = []) => {
    for (let t = 0; t < s / TICK_DT; t++) stepBall(ball, def, TICK_DT, t === 0 ? kickers : [], GOLF2_MAP.obstacles, GOLF2_MAP.bounds);
  };

  it("quem lhe toca chuta-a; o atrito pára-a", () => {
    const b = newBall(def);
    run(b, 0.05, [{ x: -0.3, z: 0 }]);
    expect(b.vx).toBeGreaterThan(5);
    run(b, 6);
    expect(b.vx).toBe(0);
    expect(b.x).toBeGreaterThan(2);
  });

  it("ressalta nas paredes (muro do campo) e nunca fica dentro delas", () => {
    const b = { ...newBall(def), z: -5.5, vz: -10 };
    let minZ = 0;
    for (let t = 0; t < 40; t++) {
      stepBall(b, def, TICK_DT, [], GOLF2_MAP.obstacles, GOLF2_MAP.bounds);
      minZ = Math.min(minZ, b.z);
      for (const o of GOLF2_MAP.obstacles) {
        expect(Math.abs(b.x - o.x) < o.width / 2 && Math.abs(b.z - o.z) < o.depth / 2).toBe(false);
      }
    }
    // o muro norte está em z -7,2: a bola não passa e volta para o campo
    expect(minZ).toBeGreaterThan(-7.2);
    expect(b.vz).toBeGreaterThanOrEqual(0);
  });

  it("parada fora do campo, volta ao meio", () => {
    const b = { ...newBall(def), x: 25, z: -10.5 };
    run(b, BALL_RESET_IDLE_MS / 1000 + 0.1);
    expect(b.x).toBe(def.start.x);
    expect(b.z).toBe(def.start.z);
  });

  it("os desenhos da Ilha e do Golf 2 são os mesmos dados que os mapas usam", () => {
    expect(ILHA_MAP.obstacles.map((o) => o.id)).toEqual(ILHA_LAYOUT.colliders.map((c) => c.id));
    expect(GOLF2_MAP.obstacles.map((o) => o.id)).toEqual(GOLF2_LAYOUT.colliders.map((c) => c.id));
  });
});
