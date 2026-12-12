import { describe, expect, it } from "vitest";
import {
  BAIRRO_ITEM_COUNTS,
  BAIRRO_MAP,
  ITEM_RESPAWN_PLAYER_DIST,
  ITEM_SAME_KIND_MIN_DIST,
  ITEM_ZONE_COLS,
  ITEM_ZONE_ROWS,
  insideObstacle,
  itemRespawnSpot,
  onRoad,
  zoneOf,
  type ItemKind,
} from "../src";

const spawns = BAIRRO_MAP.weaponSpawns!;

describe("objectos espalhados pelo bairro", () => {
  it("estão todos, fora da estrada e das paredes", () => {
    const total = Object.values(BAIRRO_ITEM_COUNTS).reduce((a, b) => a + b, 0);
    expect(spawns.length).toBe(total);
    for (const s of spawns) {
      expect(onRoad(s, BAIRRO_MAP.lanes)).toBe(false);
      expect(insideObstacle(s, BAIRRO_MAP.obstacles, 0.35)).toBe(false);
    }
  });

  it("dois iguais estão sempre a 8 m ou mais, e cada tipo em zonas diferentes", () => {
    for (const a of spawns) {
      for (const b of spawns) {
        if (a !== b && a.kind === b.kind) {
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(ITEM_SAME_KIND_MIN_DIST);
        }
      }
    }
    for (const kind of Object.keys(BAIRRO_ITEM_COUNTS) as ItemKind[]) {
      const of = spawns.filter((s) => s.kind === kind);
      expect(new Set(of.map((s) => zoneOf(BAIRRO_MAP, s))).size).toBe(of.length);
    }
    // cobrem quase todas as zonas do mapa
    expect(new Set(spawns.map((s) => zoneOf(BAIRRO_MAP, s))).size).toBeGreaterThanOrEqual(ITEM_ZONE_COLS * ITEM_ZONE_ROWS - 1);
  });

  it("ao voltar: longe dos jogadores (> 6 m) e dos iguais (≥ 8 m)", () => {
    let seed = 5;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const players = [
      { x: -20, z: 0 },
      { x: 10, z: 10 },
      { x: 30, z: -20 },
    ];
    const items = spawns.filter((s) => s.id !== "wp-catana-1");
    for (let i = 0; i < 30; i++) {
      const p = itemRespawnSpot(BAIRRO_MAP, "catana", items, players, rand)!;
      expect(p).not.toBeNull();
      for (const q of players) expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeGreaterThan(ITEM_RESPAWN_PLAYER_DIST);
      for (const s of items.filter((s) => s.kind === "catana")) {
        expect(Math.hypot(s.x - p.x, s.z - p.z)).toBeGreaterThanOrEqual(ITEM_SAME_KIND_MIN_DIST);
      }
      expect(onRoad(p, BAIRRO_MAP.lanes)).toBe(false);
    }
  });
});

describe("partidas com armas de fogo", () => {
  it("a cada 5 partidas; a pistola em cima do candongueiro parado e a AK no meio da praça, ao alcance de E", async () => {
    const { isFirearmsMatch, ITEM_PICKUP_RANGE, PLAYER_RADIUS, koXp, XP_KO_MIN, nextSpread, recoverSpread, shotShieldCost } = await import("../src");
    expect([1, 2, 3, 4, 5, 6, 10].map((n) => isFirearmsMatch(n))).toEqual([false, false, false, false, true, false, true]);
    const spots = BAIRRO_MAP.firearmSpots!;
    const van = BAIRRO_MAP.obstacles.find((o) => o.id === "parked-candongueiro")!;
    expect(van.kind).toBe("candongueiro");
    expect(spots.pistola).toEqual({ x: van.x, z: van.z });
    // encostado ao lado do carro chega-se à pistola
    expect(van.width / 2 + PLAYER_RADIUS).toBeLessThan(ITEM_PICKUP_RANGE);
    expect(insideObstacle(spots.ak, BAIRRO_MAP.obstacles, 0.35)).toBe(false);
    expect(onRoad(spots.pistola, BAIRRO_MAP.lanes)).toBe(false);
    // KO a tiro dá o mínimo de XP; a AK abre a dispersão e volta a fechar
    expect(koXp("ak")).toBe(XP_KO_MIN);
    let s = 0;
    for (let i = 0; i < 20; i++) s = nextSpread("ak", s);
    expect(s).toBe(12);
    expect(recoverSpread("ak", s, 1000)).toBe(2);
    expect(shotShieldCost("bidao")).toBe(3);
  });
});
