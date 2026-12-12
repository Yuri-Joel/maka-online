import { describe, expect, it } from "vitest";
import { BAIRRO_MAP, MAX_LIVES, TICK_MS, ZUNGUEIRA_FIRST_S, type Team } from "@maka/shared";
import { createAmbient, tickAmbient, type Ambient } from "../src/rooms/ambient";
import { Npc, Player, Vehicle } from "../src/rooms/StreetState";
import { newRuntime, tickWorld, type PlayerRuntime, type World } from "../src/rooms/sim";

function setup(seed = 42) {
  const players = new Map<string, Player>();
  const runtime = new Map<string, PlayerRuntime>();
  const npcs = new Map<string, Npc>();
  const vehicles = new Map<string, Vehicle>();
  const world: World = { players, runtime, nowMs: 0, events: [], map: BAIRRO_MAP };
  const amb: Ambient = createAmbient(BAIRRO_MAP, npcs, vehicles, 0, seed);
  const add = (id: string, team: Team, x: number, z: number) => {
    const p = new Player();
    p.id = id;
    p.team = team;
    p.x = x;
    p.z = z;
    players.set(id, p);
    runtime.set(id, newRuntime(`u-${id}`));
    return p;
  };
  const tick = () => {
    world.nowMs += TICK_MS;
    tickWorld(world);
    tickAmbient(world, amb);
  };
  const run = (ms: number, each?: () => void) => {
    for (let t = 0; t < ms; t += TICK_MS) {
      each?.();
      tick();
    }
  };
  return { world, amb, npcs, vehicles, add, tick, run };
}

describe("carros", () => {
  it("aparecem nas faixas, andam e saem do mapa", () => {
    const { vehicles, run, amb } = setup();
    run(10_000);
    expect(vehicles.size).toBeGreaterThan(0);
    for (const v of vehicles.values()) {
      expect(["candongueiro", "sedan", "suv", "truck"]).toContain(v.kind);
    }
    const seen = amb.seq;
    run(60_000);
    // continuam a passar e não se acumulam (saem do outro lado)
    expect(amb.seq).toBeGreaterThan(seen);
    expect(vehicles.size).toBeLessThan(25);
  });

  it("não se atravessam na mesma faixa", () => {
    const { amb, run } = setup(7);
    run(60_000, () => {
      for (const a of amb.cars.values())
        for (const b of amb.cars.values()) {
          if (a === b || a.lane !== b.lane) continue;
          expect(Math.abs(a.dist - b.dist)).toBeGreaterThan((a.length + b.length) / 2 - 0.05);
        }
    });
  });

  /** espera um carro rápido nesta faixa e põe o jogador mesmo à frente do pára-choques */
  function jumpInFront(env: ReturnType<typeof setup>, laneId: string, p: Player) {
    for (let t = 0; t < 30_000; t += TICK_MS) {
      for (const car of env.amb.cars.values()) {
        const v = env.vehicles.get(car.id)!;
        if (car.lane.id !== laneId || v.speed < 6 || car.dist < 15) continue;
        const ahead = car.length / 2 + 0.2;
        p.x = v.x + car.ux * ahead;
        p.z = v.z + car.uz * ahead;
        env.world.events.length = 0;
        return true;
      }
      env.tick();
    }
    return false;
  }

  it("travam e buzinam para quem está parado na faixa (atravessar é seguro com tempo)", () => {
    const env = setup();
    const lane = BAIRRO_MAP.lanes.find((l) => l.id === "av-east")!;
    const p = env.add("A", "red", 0, lane.from.z);
    let honked = false;
    env.run(30_000, () => {
      p.x = 0;
      p.z = lane.from.z;
      for (const v of env.vehicles.values()) if (v.horn) honked = true;
    });
    expect(env.world.events.some((e) => e.kind === "car")).toBe(false);
    expect(p.lives).toBe(MAX_LIVES);
    expect(honked).toBe(true);
  });

  it("quem salta para a frente de um carro rápido é atropelado: vai para a berma, fica KO e levanta-se lá", () => {
    const env = setup();
    const p = env.add("A", "red", 0, 0);
    const hits: string[] = [];
    expect(jumpInFront(env, "av-east", p)).toBe(true);
    // corre até ao atropelamento
    for (let i = 0; i < 10 && hits.length === 0; i++) {
      env.tick();
      for (const e of env.world.events) if (e.kind === "car" && e.targetId === "A") hits.push(e.attackerId);
    }
    expect(hits.length).toBe(1);
    expect(p.lives).toBe(MAX_LIVES - 1);
    // fora do asfalto da avenida (z 23,5 .. 32,5)
    const avenue = BAIRRO_MAP.streets.find((s) => s.surface === "asphalt")!;
    expect(Math.abs(p.z - avenue.z)).toBeGreaterThan(avenue.depth / 2);
    const fell = { x: p.x, z: p.z };
    env.tick(); // a animação é calculada no tick seguinte
    expect(p.anim).toBe("down");
    env.run(3_000);
    // levantou-se onde caiu, não num ponto de nascimento
    expect(p.anim).not.toBe("down");
    expect(Math.hypot(p.x - fell.x, p.z - fell.z)).toBeLessThan(1);
  });

  it("na última vida, o atropelamento elimina", () => {
    const env = setup();
    const p = env.add("A", "red", 0, 0);
    p.lives = 1;
    expect(jumpInFront(env, "road-north", p) || jumpInFront(env, "av-west", p)).toBe(true);
    env.run(1_000);
    expect(p.out).toBe(true);
  });

  it("de lado ou devagar o carro só empurra (sem tirar vida)", () => {
    const env = setup();
    const p = env.add("A", "red", 0, 0);
    let placed = false;
    env.run(30_000, () => {
      if (placed) return;
      for (const car of env.amb.cars.values()) {
        const v = env.vehicles.get(car.id)!;
        if (car.lane.id !== "av-east" || car.dist < 15) continue;
        // colado à porta do lado esquerdo
        p.x = v.x - car.uz * (car.width / 2 + 0.1);
        p.z = v.z + car.ux * (car.width / 2 + 0.1);
        placed = true;
        return;
      }
    });
    expect(placed).toBe(true);
    env.run(500);
    expect(p.lives).toBe(MAX_LIVES);
  });
});

describe("figurantes", () => {
  it("andam pelas ruas sem entrar nas casas", () => {
    const { npcs, run } = setup();
    const peds = [...npcs.values()].filter((n) => n.kind === "pedestrian");
    expect(peds.length).toBe(BAIRRO_MAP.pedestrians);
    const houses = BAIRRO_MAP.obstacles.filter((o) => o.kind === "house");
    run(30_000, () => {
      for (const n of peds) {
        const inside = houses.find((h) => Math.abs(n.x - h.x) * 2 < h.width && Math.abs(n.z - h.z) * 2 < h.depth);
        expect(inside, `${n.id} dentro de ${inside?.id} em (${n.x.toFixed(1)},${n.z.toFixed(1)})`).toBeUndefined();
      }
    });
  });

  it("fogem a correr quando há porrada perto", () => {
    const { npcs, world, tick } = setup();
    const ped = [...npcs.values()].find((n) => n.kind === "pedestrian")!;
    tick();
    const x = ped.x;
    const z = ped.z;
    world.events.push({ attackerId: "A", targetId: "B", kind: "punch_l", damage: 7, blocked: false, lifeLost: false, eliminated: false, x, z });
    tick();
    expect(ped.anim).toBe("run");
    for (let i = 0; i < 40; i++) tick();
    expect(Math.hypot(ped.x - x, ped.z - z)).toBeGreaterThan(4);
  });
});

describe("zungueira e água", () => {
  function withZungueira() {
    const s = setup();
    s.run(ZUNGUEIRA_FIRST_S * 1000 + 100);
    const z = [...s.npcs.values()].find((n) => n.kind === "zungueira")!;
    expect(z).toBeDefined();
    return { ...s, z };
  }
  const press = (s: ReturnType<typeof setup>, id: string) => {
    s.world.runtime.get(id)!.useRequested = true;
    s.tick();
  };

  it("aparece, pára quando alguém chega perto e dá +1 vida", () => {
    const s = withZungueira();
    const p = s.add("A", "red", s.z.x + 1, s.z.z);
    p.lives = 2;
    s.tick();
    const pos = { x: s.z.x, z: s.z.z };
    s.tick();
    expect(s.z.anim).toBe("idle");
    expect(s.z.x).toBeCloseTo(pos.x);
    p.x = s.z.x + 1;
    p.z = s.z.z;
    press(s, "A");
    expect(p.lives).toBe(3);
    expect(s.z.stock).toBe(3);
    expect(s.amb.water.at(-1)).toMatchObject({ playerId: "A", kind: "take", stored: false });
  });

  it("com as vidas cheias guarda a garrafa e dá-a a um colega", () => {
    const s = withZungueira();
    const a = s.add("A", "red", s.z.x + 1, s.z.z);
    press(s, "A");
    expect(a.lives).toBe(MAX_LIVES);
    expect(a.water).toBe(true);
    press(s, "A"); // já tem garrafa: não leva outra
    expect(s.z.stock).toBe(3);

    const b = s.add("B", "red", a.x + 1, a.z);
    b.lives = 1;
    const enemy = s.add("C", "blue", a.x - 1, a.z);
    enemy.lives = 1;
    press(s, "A");
    expect(b.lives).toBe(2);
    expect(enemy.lives).toBe(1);
    expect(a.water).toBe(false);
  });

  it("bebe a própria garrafa quando perde uma vida", () => {
    const s = withZungueira();
    const a = s.add("A", "red", s.z.x + 1, s.z.z);
    press(s, "A");
    a.x = -30; // longe da zungueira
    a.z = -8;
    a.lives = 2;
    press(s, "A");
    expect(a.lives).toBe(3);
    expect(a.water).toBe(false);
    expect(s.amb.water.at(-1)?.kind).toBe("drink");
  });
});
