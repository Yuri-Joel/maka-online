import { describe, expect, it } from "vitest";
import {
  InputMessageSchema,
  MAP_BOUNDS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  SPAWN_POINTS,
  TICK_DT,
  WATER_QUEUE_OBSTACLES,
  collidesWithAny,
  facing,
  inCone,
  normalizeMove,
  stepMovement,
  type Obstacle,
} from "../src";

const step = (p: { x: number; z: number }, dx: number, dz: number, obstacles: readonly Obstacle[] = []) =>
  stepMovement(p, dx, dz, { dt: TICK_DT, obstacles });

describe("movimento", () => {
  it("anda PLAYER_SPEED * dt por tick", () => {
    const p = step({ x: 0, z: 0 }, 1, 0);
    expect(p.x).toBeCloseTo(PLAYER_SPEED * TICK_DT);
    expect(p.z).toBe(0);
  });

  it("na diagonal não anda mais depressa", () => {
    const p = step({ x: 0, z: 0 }, 1, 1);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(PLAYER_SPEED * TICK_DT);
  });

  it("normaliza entradas inválidas para zero", () => {
    expect(normalizeMove(NaN, 1)).toEqual({ x: 0, z: 0 });
    expect(normalizeMove(Infinity, 0)).toEqual({ x: 0, z: 0 });
  });

  it("fica dentro dos limites do mapa", () => {
    let p = { x: 0, z: 0 };
    for (let i = 0; i < 1000; i++) p = step(p, 1, 1);
    expect(p.x).toBeCloseTo(MAP_BOUNDS.maxX - PLAYER_RADIUS);
    expect(p.z).toBeCloseTo(MAP_BOUNDS.maxZ - PLAYER_RADIUS);
    for (let i = 0; i < 1000; i++) p = step(p, -1, -1);
    expect(p.x).toBeCloseTo(MAP_BOUNDS.minX + PLAYER_RADIUS);
    expect(p.z).toBeCloseTo(MAP_BOUNDS.minZ + PLAYER_RADIUS);
  });
});

describe("colisão", () => {
  const wall: Obstacle = { id: "w", kind: "wall", x: 3, z: 0, width: 1, depth: 10 };

  it("pára contra uma parede e não a atravessa", () => {
    let p = { x: 0, z: 0 };
    for (let i = 0; i < 200; i++) p = step(p, 1, 0, [wall]);
    expect(p.x).toBeCloseTo(wall.x - wall.width / 2 - PLAYER_RADIUS, 5);
    expect(collidesWithAny(p, PLAYER_RADIUS, [wall])).toBe(false);
  });

  it("desliza ao longo da parede quando anda na diagonal", () => {
    let p = { x: 2, z: 0 };
    for (let i = 0; i < 20; i++) p = step(p, 1, 1, [wall]);
    expect(p.z).toBeGreaterThan(1); // continua a avançar em Z
    expect(collidesWithAny(p, PLAYER_RADIUS, [wall])).toBe(false);
  });

  it("um jogador nascido dentro de um obstáculo é expulso", () => {
    const p = step({ x: 3, z: 0.1 }, 0, 0, [wall]);
    expect(collidesWithAny(p, PLAYER_RADIUS, [wall])).toBe(false);
  });

  it("caminhadas aleatórias no mapa real nunca acabam dentro de obstáculos ou fora do mapa", () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32) * 2 - 1;
    for (const spawn of SPAWN_POINTS) {
      let p = { ...spawn };
      let dx = rnd();
      let dz = rnd();
      for (let i = 0; i < 2000; i++) {
        if (i % 15 === 0) [dx, dz] = [rnd(), rnd()];
        p = step(p, dx, dz, WATER_QUEUE_OBSTACLES);
        expect(collidesWithAny(p, PLAYER_RADIUS, WATER_QUEUE_OBSTACLES)).toBe(false);
        expect(p.x).toBeGreaterThanOrEqual(MAP_BOUNDS.minX + PLAYER_RADIUS - 1e-9);
        expect(p.x).toBeLessThanOrEqual(MAP_BOUNDS.maxX - PLAYER_RADIUS + 1e-9);
        expect(p.z).toBeGreaterThanOrEqual(MAP_BOUNDS.minZ + PLAYER_RADIUS - 1e-9);
        expect(p.z).toBeLessThanOrEqual(MAP_BOUNDS.maxZ - PLAYER_RADIUS + 1e-9);
      }
    }
  });
});

describe("mapa", () => {
  it("os pontos de nascimento estão livres e dentro do mapa", () => {
    for (const s of SPAWN_POINTS) {
      expect(collidesWithAny(s, PLAYER_RADIUS, WATER_QUEUE_OBSTACLES)).toBe(false);
      expect(Math.abs(s.x)).toBeLessThan(MAP_BOUNDS.maxX - PLAYER_RADIUS);
      expect(Math.abs(s.z)).toBeLessThan(MAP_BOUNDS.maxZ - PLAYER_RADIUS);
    }
  });

  it("os obstáculos estão dentro do mapa e têm ids únicos", () => {
    const ids = new Set(WATER_QUEUE_OBSTACLES.map((o) => o.id));
    expect(ids.size).toBe(WATER_QUEUE_OBSTACLES.length);
    for (const o of WATER_QUEUE_OBSTACLES) {
      expect(o.x - o.width / 2).toBeGreaterThanOrEqual(MAP_BOUNDS.minX);
      expect(o.x + o.width / 2).toBeLessThanOrEqual(MAP_BOUNDS.maxX);
      expect(o.z - o.depth / 2).toBeGreaterThanOrEqual(MAP_BOUNDS.minZ);
      expect(o.z + o.depth / 2).toBeLessThanOrEqual(MAP_BOUNDS.maxZ);
    }
  });
});

describe("direcção e soco", () => {
  it("facing: 0 = +Z, π/2 = +X, mantém quando parado", () => {
    expect(facing(0, 1, 9)).toBeCloseTo(0);
    expect(facing(1, 0, 9)).toBeCloseTo(Math.PI / 2);
    expect(facing(0, 0, 1.23)).toBe(1.23);
  });

  it("inCone: à frente e dentro do alcance", () => {
    // a olhar para +Z
    expect(inCone(0, 0, 0, 0, 1, 1.2, 80)).toBe(true);
    expect(inCone(0, 0, 0, 0, 2, 1.2, 80)).toBe(false); // longe
    expect(inCone(0, 0, 0, 0, -1, 1.2, 80)).toBe(false); // atrás
    expect(inCone(0, 0, 0, 1, 0, 1.2, 80)).toBe(false); // ao lado (90°)
    expect(inCone(0, 0, Math.PI / 2, 1, 0, 1.2, 80)).toBe(true); // a olhar para +X
    expect(inCone(0, 0, Math.PI, 0.1, 0.1, 1.2, 10)).toBe(true); // colados
  });
});

describe("InputMessageSchema", () => {
  it("kick, grab e block são opcionais (false por omissão)", () => {
    const r = InputMessageSchema.parse({ seq: 1, dx: 0, dz: 0, punch: true });
    expect(r).toMatchObject({ kick: false, grab: false, block: false });
  });

  it("aceita input válido e rejeita o resto", () => {
    expect(InputMessageSchema.safeParse({ seq: 1, dx: 0.5, dz: -1, punch: false }).success).toBe(true);
    for (const bad of [
      { seq: -1, dx: 0, dz: 0, punch: false },
      { seq: 1.5, dx: 0, dz: 0, punch: false },
      { seq: 1, dx: 2, dz: 0, punch: false },
      { seq: 1, dx: NaN, dz: 0, punch: false },
      { seq: 1, dx: 0, dz: 0, punch: "sim" },
      { seq: 1, dx: 0, dz: 0 },
      null,
      "input",
    ]) {
      expect(InputMessageSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("esquinas", () => {
  const wallA = { id: "a", kind: "house" as const, x: 0, z: 0, width: 4, depth: 4 };
  // casa seguinte, 30 cm mais saída para a rua (z maior)
  const wallB = { id: "b", kind: "house" as const, x: 4, z: 0.3, width: 4, depth: 4 };

  it("contorna a ponta de uma casa que sobressai um pouco", () => {
    // a andar ao longo das fachadas, encostado à primeira casa
    let p = { x: -1, z: 2 + PLAYER_RADIUS + 0.01 };
    for (let i = 0; i < 60; i++) p = stepMovement(p, 1, 0, { dt: 0.05, obstacles: [wallA, wallB], bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 } });
    expect(p.x).toBeGreaterThan(5);
    expect(collidesWithAny(p, PLAYER_RADIUS, [wallA, wallB])).toBe(false);
  });

  it("não atravessa uma parede a sério", () => {
    let p = { x: -5, z: 0 };
    for (let i = 0; i < 60; i++) p = stepMovement(p, 1, 0, { dt: 0.05, obstacles: [wallA], bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 } });
    expect(p.x).toBeLessThanOrEqual(-2 - PLAYER_RADIUS + 1e-6);
  });
});
