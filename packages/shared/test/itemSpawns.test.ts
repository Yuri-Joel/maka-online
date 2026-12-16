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

describe("armas de fogo em todas as partidas", () => {
  it("vagas aos 20 s e aos 2:30; em cada uma uma 38 e uma AK fora das paredes e da estrada, longe uma da outra", async () => {
    const { FIREARM_MIN_GAP, FIREARM_WAVE_KINDS, firearmSpots, firearmWavesDue, ITEMS, HP_PER_LIFE, koXp, XP_KO_MIN, nextSpread, recoverSpread, shotShieldCost, MAPS, MAP_IDS } =
      await import("../src");
    expect([0, 19_999, 20_000, 149_999, 150_000, 300_000].map((t) => firearmWavesDue(t))).toEqual([0, 0, 1, 1, 2, 2]);
    // a 38 tira uma vida em 3 tiros; a AK em 5
    expect(3 * ITEMS.pistola.gun!.damage).toBeGreaterThanOrEqual(HP_PER_LIFE);
    expect(2 * ITEMS.pistola.gun!.damage).toBeLessThan(HP_PER_LIFE);
    expect(Math.ceil(HP_PER_LIFE / ITEMS.ak.gun!.damage)).toBe(5);
    for (const id of MAP_IDS) {
      const map = MAPS[id];
      let seed = 7;
      const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let k = 0; k < 10; k++) {
        const spots = firearmSpots(map, FIREARM_WAVE_KINDS, [], [], rand);
        expect(spots.map((s) => s.kind), id).toEqual(["pistola", "ak"]);
        for (const s of spots) {
          expect(insideObstacle(s, map.obstacles, 0.35), id).toBe(false);
          expect(onRoad(s, map.lanes), id).toBe(false);
        }
        expect(Math.hypot(spots[0]!.x - spots[1]!.x, spots[0]!.z - spots[1]!.z), id).toBeGreaterThanOrEqual(FIREARM_MIN_GAP);
      }
    }
    // KO a tiro dá o mínimo de XP; a AK abre a dispersão e volta a fechar
    expect(koXp("ak")).toBe(XP_KO_MIN);
    let s = 0;
    for (let i = 0; i < 20; i++) s = nextSpread("ak", s);
    expect(s).toBe(12);
    expect(recoverSpread("ak", s, 1000)).toBe(2);
    expect(shotShieldCost("bidao")).toBe(3);
  });
});
