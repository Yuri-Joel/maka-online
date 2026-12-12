import { describe, expect, it } from "vitest";
import { BAIRRO_MAP, SPAWN_SAFE_DIST, lineBlocked, onRoad } from "@maka/shared";
import { Player } from "../src/rooms/StreetState";
import { spawnFor } from "../src/rooms/sim";

const mk = (id: string, team: "red" | "blue", x: number, z: number) => Object.assign(new Player(), { id, name: id, team, x, z });

describe("renascer", () => {
  it("equipas: 50 renascimentos na metade certa, fora da estrada e sem inimigo à vista a < 10 m", () => {
    const world = { map: BAIRRO_MAP, ffa: false };
    const enemies = [mk("b1", "blue", -10, 0), mk("b2", "blue", -30, 10), mk("b3", "blue", -20, -20)];
    for (let i = 0; i < 50; i++) {
      const me = mk("r", "red", 0, 0);
      const s = spawnFor(world, me, [me, ...enemies, mk("r2", "red", -15, 5)]);
      expect(s.x).toBeLessThan(0);
      expect(onRoad(s, BAIRRO_MAP.lanes)).toBe(false);
      for (const e of enemies) {
        if (Math.hypot(e.x - s.x, e.z - s.z) < SPAWN_SAFE_DIST) expect(lineBlocked(s.x, s.z, e.x, e.z, BAIRRO_MAP.obstacles)).toBe(true);
      }
    }
  });

  it("todos contra todos: nasce longe de toda a gente (a mais de 15 m)", () => {
    const world = { map: BAIRRO_MAP, ffa: true };
    const others = [mk("a", "red", -30, -20), mk("b", "red", 30, 20), mk("c", "blue", 0, 0)];
    const me = mk("me", "blue", 0, 0);
    const s = spawnFor(world, me, others);
    expect(Math.min(...others.map((o) => Math.hypot(o.x - s.x, o.z - s.z)))).toBeGreaterThan(15);
  });
});
