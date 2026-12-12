import { describe, expect, it } from "vitest";
import {
  BAIRRO_MAP,
  SPAWN_SAFE_DIST,
  chooseSpawn,
  insideObstacle,
  lineBlocked,
  onRoad,
  spawnGrid,
  teamSide,
  type SpawnOther,
} from "../src";

const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

describe("onde se nasce", () => {
  it("a grelha cobre o mapa todo sem estrada nem paredes", () => {
    const g = spawnGrid(BAIRRO_MAP);
    expect(g.length).toBeGreaterThan(150);
    for (const p of g) {
      expect(onRoad(p, BAIRRO_MAP.lanes)).toBe(false);
      expect(insideObstacle(p, BAIRRO_MAP.obstacles, 0.35)).toBe(false);
    }
  });

  it("equipas: cada uma na sua metade (vermelhos a oeste, azuis a este)", () => {
    const rand = seeded(1);
    for (let i = 0; i < 20; i++) {
      const r = chooseSpawn({ map: BAIRRO_MAP, layout: "side", team: "red", others: [], rand });
      const b = chooseSpawn({ map: BAIRRO_MAP, layout: "side", team: "blue", others: [], rand });
      expect(r.x).toBeLessThan(0);
      expect(b.x).toBeGreaterThan(0);
      expect(teamSide("red", BAIRRO_MAP, r)).toBe(true);
    }
  });

  it("nenhum inimigo à vista a menos de 10 m (com 6 inimigos espalhados na metade)", () => {
    const rand = seeded(7);
    const others: SpawnOther[] = [-40, -30, -20, -10, -5, -35].map((x, i) => ({ x, z: -20 + i * 7, enemy: true }));
    for (let i = 0; i < 10; i++) {
      const p = chooseSpawn({ map: BAIRRO_MAP, layout: "side", team: "red", others, rand });
      for (const e of others) {
        const d = Math.hypot(e.x - p.x, e.z - p.z);
        if (d < SPAWN_SAFE_DIST) expect(lineBlocked(p.x, p.z, e.x, e.z, BAIRRO_MAP.obstacles)).toBe(true);
      }
    }
  });

  it("todos contra todos: 8 lutadores ficam espalhados (cada um a mais de 12 m do mais perto)", () => {
    const rand = seeded(3);
    const placed: SpawnOther[] = [];
    for (let i = 0; i < 8; i++) {
      const p = chooseSpawn({ map: BAIRRO_MAP, layout: "spread", team: "red", others: placed, rand });
      placed.push({ ...p, enemy: true });
    }
    for (const a of placed) {
      const nearest = Math.min(...placed.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.z - b.z)));
      expect(nearest).toBeGreaterThan(12);
    }
  });
});
