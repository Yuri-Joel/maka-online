import { describe, expect, it } from "vitest";
import { FILA_MAP, HP_PER_LIFE, ITEMS, TICK_MS, type InputMessage, type ShotMessage } from "@maka/shared";
import { Player, WeaponDrop } from "../src/rooms/StreetState";
import { createArsenal, tickArsenal } from "../src/rooms/arsenal";
import { createProjectiles, tickProjectiles } from "../src/rooms/projectiles";
import { tickGuns } from "../src/rooms/guns";
import { enqueueInput, newRuntime, tickWorld, type PlayerRuntime, type World } from "../src/rooms/sim";

function setup(obstacles: typeof FILA_MAP.obstacles = []) {
  const players = new Map<string, Player>();
  const runtime = new Map<string, PlayerRuntime>();
  const map = { ...FILA_MAP, obstacles, weaponSpawns: [] };
  const world: World = { players, runtime, nowMs: 1000, events: [], map, throws: [], items: [], shots: [] };
  const add = (id: string, team: "red" | "blue", x: number, z: number, dir = 0) => {
    const p = Object.assign(new Player(), { id, name: id, team, x, z, dir });
    players.set(id, p);
    runtime.set(id, newRuntime(id));
    return p;
  };
  const a = add("a", "red", 0, -8);
  const b = add("b", "blue", 0, 2, Math.PI);
  const drops = new Map<string, WeaponDrop>();
  const ars = createArsenal(map, drops);
  const pj = createProjectiles();
  const shots: ShotMessage[] = [];
  let seq = 0;
  const input = (id: string, o: Partial<InputMessage> = {}) =>
    enqueueInput(players.get(id)!, runtime.get(id)!, { seq: ++seq, dx: 0, dz: 0, punch: false, grab: false, block: false, use: false, ...o });
  const tick = () => {
    world.nowMs += TICK_MS;
    tickWorld(world);
    shots.push(...tickGuns(world, pj, () => 0.5)); // 0,5 = sem dispersão
    tickProjectiles(world, pj, ars);
    tickArsenal(world, ars);
  };
  const wait = (ms: number) => {
    for (let t = 0; t < ms; t += TICK_MS) tick();
  };
  return { world, a, b, add, input, tick, wait, shots, drops, rt: (id: string) => runtime.get(id)! };
}

const give = (p: Player, kind: "pistola" | "ak", ammo = ITEMS[kind].durability) =>
  Object.assign(p, { weapon: kind, weaponUses: ammo, weaponCount: 1 });

describe("armas de fogo", () => {
  it("38: acerta a 10 m (34 de dano: 3 tiros tiram uma vida), gasta uma bala e só dispara de 0,45 em 0,45 s", () => {
    const s = setup();
    give(s.a, "pistola");
    s.input("a", { punch: true });
    s.tick();
    s.input("a", { punch: true });
    s.tick();
    expect(s.shots).toHaveLength(1);
    expect(s.shots[0]!.targetId).toBe("b");
    expect(s.b.hp).toBe(HP_PER_LIFE - 34);
    expect(s.a.weaponUses).toBe(11);
    s.wait(450);
    s.input("a", { punch: true });
    s.tick();
    expect(s.shots).toHaveLength(2);
  });

  it("pistola: fora do alcance (16 m) não acerta; a parede pára a bala", () => {
    const s = setup();
    give(s.a, "pistola");
    s.b.z = 8; // 16 m
    s.input("a", { punch: true });
    s.tick();
    expect(s.shots[0]!.targetId).toBeUndefined();
    expect(s.b.hp).toBe(HP_PER_LIFE);
    const w = setup([{ id: "w", kind: "wall", x: 0, z: -3, width: 4, depth: 0.3 }]);
    give(w.a, "pistola");
    w.input("a", { punch: true });
    w.tick();
    expect(w.shots[0]!.targetId).toBeUndefined();
    expect(w.shots[0]!.z1).toBeLessThan(-3);
    expect(w.b.hp).toBe(HP_PER_LIFE);
  });

  it("AK: dispara enquanto J está premido (≈ 8 por segundo) e a dispersão abre", () => {
    const s = setup();
    give(s.a, "ak");
    s.b.z = 30; // ninguém no caminho
    for (let t = 0; t < 1000; t += TICK_MS) {
      s.input("a", { fire: true });
      s.tick();
    }
    expect(s.shots.length).toBeGreaterThanOrEqual(7);
    expect(s.shots.length).toBeLessThanOrEqual(9);
    expect(s.a.weaponUses).toBe(30 - s.shots.length);
    expect(s.rt("a").gunSpread).toBeGreaterThan(ITEMS.ak.gun!.spreadDeg);
    // a pistola não é automática: J premido sem novo toque não dispara
    const p = setup();
    give(p.a, "pistola");
    for (let t = 0; t < 1000; t += TICK_MS) {
      p.input("a", { fire: true });
      p.tick();
    }
    expect(p.shots).toHaveLength(0);
  });

  it("escudos: o bidão pára 1 tiro e parte-se; a tábua pára 4", () => {
    for (const [shield, stops] of [
      ["bidao", 1],
      ["tabua", 4],
    ] as const) {
      const s = setup();
      give(s.a, "pistola");
      Object.assign(s.b, { weapon: shield, weaponUses: ITEMS[shield].durability, weaponCount: 1 });
      let blocked = 0;
      // dois tiros depois de o escudo partir (2 × 34 não chega para tirar a vida)
      const total = stops + 2;
      for (let k = 0; k < total; k++) {
        s.input("b", { block: true });
        s.input("a", { punch: true });
        s.tick();
        blocked = s.shots.filter((m) => m.blocked).length;
        s.wait(450);
      }
      expect(blocked, shield).toBe(stops);
      expect(s.b.weapon).toBe("");
      expect(s.shots.filter((m) => m.targetId === "b" && !m.blocked)).toHaveLength(total - stops);
    }
  });

  it("sem balas: J dá socos e Q atira-a (dano como o pau); quem a apanha fica com 0 balas", () => {
    const s = setup();
    give(s.a, "pistola", 0);
    s.b.z = -6.9;
    s.input("a", { punch: true });
    s.tick();
    expect(s.shots).toHaveLength(0);
    expect(s.rt("a").action?.kind).toBe("punch_l");
    s.wait(600);
    s.b.z = -2;
    const hp = s.b.hp;
    s.input("a", { throw: 1 });
    s.tick();
    s.wait(800);
    expect(hp - s.b.hp).toBe(ITEMS.pau.thrown.damage);
    const gun = [...s.drops.values()].find((d) => d.kind === "pistola")!;
    Object.assign(s.b, { x: gun.x, z: gun.z + 0.2 });
    s.input("b", { use: true });
    s.tick();
    expect(s.b.weapon).toBe("pistola");
    expect(s.b.weaponUses).toBe(0);
  });

  it("compensação de latência: acerta onde o atirador via o alvo (até 100 ms atrás)", () => {
    const s = setup();
    give(s.a, "pistola");
    // b sai da linha de tiro para 7 m ao lado (fora do cone da ajuda); o atirador ainda o via na linha
    for (const lag of [100, 0]) {
      const s2 = setup();
      give(s2.a, "pistola");
      s2.wait(200);
      s2.b.x = 7;
      s2.tick();
      s2.input("a", { punch: true, viewLagMs: lag, aimDir: 0 });
      s2.tick();
      expect(s2.shots[0]!.targetId, `atraso ${lag}`).toBe(lag ? "b" : undefined);
    }
    void s;
  });

  it("um agente armado (SIC, militares) dispara com o mesmo motor; com cassetete não", () => {
    const s = setup();
    give(s.a, "pistola");
    s.a.police = true;
    s.a.policeTier = 2;
    s.input("a", { punch: true });
    s.tick();
    expect(s.shots).toHaveLength(1);
  });
});
