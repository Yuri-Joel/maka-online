import { describe, expect, it } from "vitest";
import { ATTACKS, FILA_MAP, TICK_MS, XP_KO_FIST, damageMultiplier, koXp } from "@maka/shared";
import { Player } from "../src/rooms/StreetState";
import { creditKos, enqueueInput, newRuntime, tickWorld, type PlayerRuntime, type World } from "../src/rooms/sim";

/** Dois lutadores frente a frente, a 1 m: "a" olha para "b". */
function duel(aProps: Partial<Player> = {}) {
  const players = new Map<string, Player>();
  const runtime = new Map<string, PlayerRuntime>();
  const world: World = { players, runtime, nowMs: 0, events: [], map: FILA_MAP, throws: [] };
  const a = Object.assign(new Player(), { id: "a", name: "a", team: "red", x: 0, z: 0, dir: 0 }, aProps);
  const b = Object.assign(new Player(), { id: "b", name: "b", team: "blue", x: 0, z: 1, dir: Math.PI });
  players.set("a", a);
  players.set("b", b);
  runtime.set("a", newRuntime("a"));
  runtime.set("b", newRuntime("b"));
  return { world, a, b };
}

/** "a" dá um soco; devolve o dano que "b" levou. */
function punchDamage(world: World): number {
  enqueueInput(world.players.get("a")!, world.runtime.get("a")!, { seq: 1, dx: 0, dz: 0, punch: true, grab: false, block: false, use: false });
  for (let t = 0; t < 10; t++) {
    world.nowMs += TICK_MS;
    world.events.length = 0;
    tickWorld(world);
    const hit = world.events.find((e) => e.targetId === "b");
    if (hit) return hit.damage;
  }
  throw new Error("o soco não acertou");
}

describe("letalidade no motor", () => {
  it("o soco normal dá o dano da tabela", () => {
    const { world } = duel();
    expect(punchDamage(world)).toBe(ATTACKS.punch_l.damage);
  });

  it("com 5 KOs seguidos e nível 50 bate mais (×1,3), e nunca mais do que isso", () => {
    const { world } = duel({ streak: 9, level: 50 });
    expect(damageMultiplier(50, 9)).toBeCloseTo(1.3);
    expect(punchDamage(world)).toBe(Math.round(ATTACKS.punch_l.damage * 1.3));
  });

  it("KO: soma a sequência e o XP de quem bateu; quem caiu perde a sequência", () => {
    const { world, a, b } = duel();
    b.streak = 4;
    creditKos(world, [{ attackerId: "a", targetId: "b", lifeLost: true, kind: "punch_l" }]);
    creditKos(world, [{ attackerId: "a", targetId: "b", lifeLost: true, kind: "punch_r", weapon: "catana" }]);
    creditKos(world, [{ attackerId: "a", targetId: "b", lifeLost: true, kind: "projectile", weapon: "pedra" }]);
    expect(a.kos).toBe(3);
    expect(a.streak).toBe(3);
    expect(b.streak).toBe(0);
    expect(a.matchXp).toBe(XP_KO_FIST + koXp("catana") + koXp("pedra", true));
    // agora é "a" quem cai: a sequência volta a zero
    creditKos(world, [{ attackerId: "b", targetId: "a", lifeLost: true, kind: "hook" }]);
    expect(a.streak).toBe(0);
    expect(b.streak).toBe(1);
  });

  it("atropelado por um carro: ninguém ganha nada, mas a sequência perde-se", () => {
    const { world, a } = duel({ streak: 5 });
    creditKos(world, [{ attackerId: "car-1", targetId: "a", lifeLost: true, kind: "car" }]);
    expect(a.streak).toBe(0);
    expect(a.downs).toBe(1);
  });
});
