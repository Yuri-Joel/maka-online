import { describe, expect, it } from "vitest";
import {
  ATTACKS,
  BLOCK_DAMAGE_FACTOR,
  COMBO_WINDOW_MS,
  GRAB,
  HP_PER_LIFE,
  INPUT_QUEUE_MAX,
  LIFE_LOST_DOWN_MS,
  MAX_LIVES,
  PLAYER_SPEED,
  TICK_DT,
  TICK_MS,
  PLAYER_BODY_RADIUS,
  WEAPON_HOOK_FACTOR,
  WEAPON_SPECS,
  BAIRRO_MAP,
  PLAYER_RADIUS,
  collidesWithAny,
  type InputMessageIn,
  type Team,
} from "@maka/shared";
import { Player } from "../src/rooms/StreetState";
import {
  enqueueInput,
  newRuntime,
  pickSpawn,
  tickWorld,
  winnerOnTime,
  type PlayerRuntime,
  type World,
} from "../src/rooms/sim";

/** Mundo de teste: A (vermelho) em (0,0) a olhar para +Z; B (azul) em (0,1) a olhar para A. */
function setup(extra: Array<{ id: string; team: Team; x: number; z: number; dir?: number }> = []) {
  const players = new Map<string, Player>();
  const runtime = new Map<string, PlayerRuntime>();
  const add = (id: string, team: Team, x: number, z: number, dir = 0) => {
    const p = new Player();
    Object.assign(p, { id, name: id, team, x, z, dir });
    players.set(id, p);
    runtime.set(id, newRuntime(`u-${id}`));
    return p;
  };
  add("A", "red", 0, 0, 0);
  add("B", "blue", 0, 1, Math.PI);
  for (const e of extra) add(e.id, e.team, e.x, e.z, e.dir);
  const world: World = { players, runtime, nowMs: 1000, events: [] };
  const seq = new Map<string, number>();

  const P = (id: string) => players.get(id)!;
  const R = (id: string) => runtime.get(id)!;
  /** envia um input e avança um tick */
  const input = (id: string, i: Partial<InputMessageIn> = {}) => {
    const s = (seq.get(id) ?? 0) + 1;
    seq.set(id, s);
    enqueueInput(P(id), R(id), {
      seq: s,
      dx: 0,
      dz: 0,
      punch: false,
      kick: false,
      grab: false,
      block: false,
      use: false,
      ...i,
    });
  };
  const tick = () => {
    world.nowMs += TICK_MS;
    tickWorld(world);
  };
  /** avança ms milissegundos; `hold` é um input mantido em todos os ticks (p.ex. a guarda) */
  const wait = (ms: number, hold?: Record<string, Partial<InputMessageIn>>) => {
    for (let t = 0; t < ms; t += TICK_MS) {
      for (const [id, i] of Object.entries(hold ?? {})) input(id, i);
      tick();
    }
  };
  return { world, players, P, R, input, tick, wait };
}

describe("fila de inputs", () => {
  it("ignora seq repetido ou antigo e limita a fila", () => {
    const { P, R } = setup();
    const base = { dx: 1, dz: 0, punch: false, kick: false, grab: false, block: false, use: false };
    expect(enqueueInput(P("A"), R("A"), { seq: 1, ...base })).toBe(true);
    expect(enqueueInput(P("A"), R("A"), { seq: 1, ...base })).toBe(false);
    for (let s = 2; s <= 50; s++) enqueueInput(P("A"), R("A"), { seq: s, ...base });
    expect(R("A").queue.length).toBe(INPUT_QUEUE_MAX);
  });

  it("no máximo 2 passos por tick (sem speed hack)", () => {
    const { P, R, tick } = setup();
    for (let s = 1; s <= 10; s++) {
      enqueueInput(P("A"), R("A"), { seq: s, dx: -1, dz: 0, punch: false, kick: false, grab: false, block: false, use: false });
    }
    const x0 = P("A").x;
    tick();
    expect(x0 - P("A").x).toBeCloseTo(2 * PLAYER_SPEED * TICK_DT);
  });

  it("walk ao andar, idle quando pára", () => {
    const { P, input, tick, wait } = setup();
    input("A", { dx: -1 });
    tick();
    expect(P("A").anim).toBe("walk");
    wait(150);
    expect(P("A").anim).toBe("idle");
  });
});

describe("socos com as duas mãos e combo", () => {
  it("esquerda → direita → gancho, e depois recomeça", () => {
    const { P, input, tick, wait } = setup();
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      input("A", { punch: true });
      tick();
      seen.push(P("A").anim);
      wait(ATTACKS.hook.durationMs + 50);
    }
    expect(seen).toEqual(["punch_l", "punch_r", "hook", "punch_l"]);
  });

  it("fora da janela do combo volta ao primeiro soco", () => {
    const { P, input, tick, wait } = setup();
    input("A", { punch: true });
    tick();
    wait(ATTACKS.punch_l.durationMs + COMBO_WINDOW_MS + 100);
    input("A", { punch: true });
    tick();
    expect(P("A").anim).toBe("punch_l");
  });

  it("carregar durante o soco guarda o seguinte (combo fluido)", () => {
    const { P, input, tick, wait } = setup();
    input("A", { punch: true });
    tick();
    input("A", { punch: true }); // ainda a meio do punch_l
    tick();
    wait(ATTACKS.punch_l.durationMs);
    expect(P("A").anim).toBe("punch_r");
  });

  it("o soco acerta o inimigo à frente: dano, atordoado e evento", () => {
    const { world, P, input, tick, wait } = setup();
    input("A", { punch: true });
    tick();
    wait(ATTACKS.punch_l.windupMs);
    expect(P("B").hp).toBe(HP_PER_LIFE - ATTACKS.punch_l.damage);
    expect(P("B").anim).toBe("hit");
    expect(world.events[0]).toMatchObject({ attackerId: "A", targetId: "B", kind: "punch_l", blocked: false });
  });

  it("não acerta colegas nem quem está atrás", () => {
    const { P, input, tick, wait } = setup([
      { id: "C", team: "red", x: 0.3, z: 0.8 },
      { id: "D", team: "blue", x: 0, z: -1 },
    ]);
    input("A", { punch: true });
    tick();
    wait(200);
    expect(P("C").hp).toBe(HP_PER_LIFE);
    expect(P("D").hp).toBe(HP_PER_LIFE);
    expect(P("B").hp).toBeLessThan(HP_PER_LIFE);
  });
});

describe("pontapé e guarda", () => {
  it("pontapé faz mais dano e empurra", () => {
    const { P, input, tick, wait } = setup();
    const z0 = P("B").z;
    input("A", { kick: true });
    tick();
    wait(ATTACKS.kick.windupMs);
    expect(P("B").hp).toBe(HP_PER_LIFE - ATTACKS.kick.damage);
    expect(P("B").z - z0).toBeGreaterThan(0.8);
  });

  it("a guarda de frente reduz o dano; por trás não protege", () => {
    const { P, input, tick, wait } = setup();
    input("A", { kick: true });
    input("B", { block: true });
    tick();
    wait(ATTACKS.kick.windupMs, { B: { block: true } });
    expect(P("B").hp).toBe(HP_PER_LIFE - Math.round(ATTACKS.kick.damage * BLOCK_DAMAGE_FACTOR));

    // B vira as costas e continua de guarda
    const s2 = setup();
    s2.P("B").dir = 0;
    s2.input("A", { kick: true });
    s2.input("B", { block: true });
    s2.tick();
    s2.wait(ATTACKS.kick.windupMs, { B: { block: true } });
    expect(s2.P("B").hp).toBe(HP_PER_LIFE - ATTACKS.kick.damage);
  });
});

describe("agarrar e projectar (judo e jiu-jitsu)", () => {
  it("projecta o adversário: dano, chão e invulnerável ao levantar", () => {
    const { world, P, input, tick, wait } = setup();
    const z0 = P("B").z;
    input("A", { grab: true });
    tick();
    wait(GRAB.windupMs);
    expect(P("B").anim).toBe("down");
    expect(P("B").hp).toBe(HP_PER_LIFE - GRAB.damage);
    expect(P("B").z - z0).toBeGreaterThan(GRAB.throwDistance - 0.3);
    expect(world.events.at(-1)?.kind).toBe("throw");

    // no chão não leva mais golpes
    const hp = P("B").hp;
    P("A").z = P("B").z - 1;
    input("A", { kick: true });
    tick();
    wait(ATTACKS.kick.windupMs);
    expect(P("B").hp).toBe(hp);
  });

  it("a guarda não trava a projecção", () => {
    const { P, input, tick, wait } = setup();
    input("A", { grab: true });
    input("B", { block: true });
    tick();
    wait(GRAB.windupMs, { B: { block: true } });
    expect(P("B").anim).toBe("down");
  });

  it("se os dois agarram ao mesmo tempo, as pegas anulam-se", () => {
    const { P, input, tick, wait } = setup();
    input("A", { grab: true });
    input("B", { grab: true });
    tick();
    wait(GRAB.windupMs);
    expect(P("A").hp).toBe(HP_PER_LIFE);
    expect(P("B").hp).toBe(HP_PER_LIFE);
    expect(P("A").anim).toBe("hit");
    expect(P("B").anim).toBe("hit");
  });

  it("agarrar no vazio não faz nada a ninguém", () => {
    const { P, input, tick, wait } = setup();
    P("B").z = 3;
    input("A", { grab: true });
    tick();
    wait(GRAB.durationMs);
    expect(P("B").hp).toBe(HP_PER_LIFE);
    expect(P("A").anim).toBe("idle");
  });
});

describe("vidas", () => {
  it("perde uma vida com hp 0, fica no chão e volta a nascer", () => {
    const { world, P, input, tick, wait } = setup();
    P("B").hp = 5;
    input("A", { kick: true });
    tick();
    wait(ATTACKS.kick.windupMs);
    expect(P("B").lives).toBe(MAX_LIVES - 1);
    expect(P("B").hp).toBe(HP_PER_LIFE);
    expect(P("B").anim).toBe("down");
    expect(world.events.at(-1)).toMatchObject({ lifeLost: true, eliminated: false });
    wait(LIFE_LOST_DOWN_MS + 100);
    expect(P("B").anim).not.toBe("down");
    expect(Math.hypot(P("B").x - P("A").x, P("B").z - P("A").z)).toBeGreaterThan(1.5); // renasceu longe
  });

  it("sem vidas fica eliminado e ignora os inputs", () => {
    const { world, P, input, tick, wait } = setup();
    P("B").lives = 1;
    P("B").hp = 5;
    input("A", { kick: true });
    tick();
    wait(ATTACKS.kick.windupMs);
    expect(P("B").out).toBe(true);
    expect(P("B").anim).toBe("out");
    expect(world.events.at(-1)).toMatchObject({ eliminated: true });
    const x = P("B").x;
    input("B", { dx: 1 });
    tick();
    expect(P("B").x).toBe(x);
  });

  it("vencedor por tempo: mais de pé, depois mais vidas, depois mais hp", () => {
    const { P, players } = setup();
    expect(winnerOnTime(players.values())).toBe("draw");
    P("B").lives = 2;
    expect(winnerOnTime(players.values())).toBe("red");
    P("A").out = true;
    expect(winnerOnTime(players.values())).toBe("blue");
  });

  it("pickSpawn evita pontos ocupados", () => {
    const a = pickSpawn([]);
    expect(pickSpawn([a])).not.toEqual(a);
  });
});

describe("armas", () => {
  it("com um pau, o soco faz o dano e o alcance do pau", () => {
    const { world, P, input, tick, wait } = setup();
    P("A").weapon = "pau";
    P("A").weaponUses = WEAPON_SPECS.pau.durability;
    // B fora do alcance do soco (1,25 m) mas dentro do pau (1,65 m)
    P("B").z = 1.5;
    input("A", { punch: true });
    tick();
    wait(ATTACKS.punch_l.windupMs);
    expect(P("B").hp).toBe(HP_PER_LIFE - WEAPON_SPECS.pau.damage);
    expect(world.events[0]).toMatchObject({ attackerId: "A", targetId: "B", weapon: "pau" });
    expect(P("A").weaponUses).toBe(WEAPON_SPECS.pau.durability - 1);
  });

  it("o gancho com arma faz mais 25%", () => {
    const { P, input, tick, wait } = setup();
    P("A").weapon = "catana";
    P("A").weaponUses = 99;
    for (let i = 0; i < 3; i++) {
      input("A", { punch: true });
      tick();
      wait(ATTACKS.hook.durationMs + 20);
      P("B").hp = HP_PER_LIFE; // o próximo golpe mede-se do zero
      P("B").x = 0;
      P("B").z = 1;
      if (i === 1) break;
    }
    input("A", { punch: true });
    tick();
    wait(ATTACKS.hook.windupMs + 20);
    expect(P("A").anim === "hook" || P("B").hp === HP_PER_LIFE - Math.round(WEAPON_SPECS.catana.damage * WEAPON_HOOK_FACTOR)).toBe(true);
  });

  it("a arma parte-se quando acabam as utilizações", () => {
    const { world, P, input, tick, wait } = setup();
    P("A").weapon = "garrafa";
    P("A").weaponUses = 1;
    input("A", { punch: true });
    tick();
    wait(ATTACKS.punch_l.windupMs);
    expect(P("A").weapon).toBe("");
    expect(world.events.at(-1)).toMatchObject({ weapon: "garrafa", weaponBroke: true });
  });

  it("falhar não gasta a arma", () => {
    const { P, input, tick, wait } = setup();
    P("A").weapon = "pau";
    P("A").weaponUses = 3;
    P("B").z = 5;
    input("A", { punch: true });
    tick();
    wait(300);
    expect(P("A").weaponUses).toBe(3);
  });
});

describe("mira e corpos", () => {
  it("parado e colado ao inimigo, o golpe vira-se para ele (mesmo a olhar ao lado)", () => {
    const { P, input, tick, wait } = setup();
    P("A").dir = Math.PI / 3; // 60°: o soco (80° de abertura) falhava
    input("A", { punch: true });
    tick();
    wait(ATTACKS.punch_l.windupMs);
    expect(P("B").hp).toBeLessThan(HP_PER_LIFE);
  });

  it("não vira para quem está atrás", () => {
    const { P, input, tick, wait } = setup();
    P("A").dir = Math.PI; // de costas para B
    input("A", { punch: true });
    tick();
    wait(ATTACKS.punch_l.windupMs);
    expect(P("B").hp).toBe(HP_PER_LIFE);
  });

  it("dois jogadores não se sobrepõem: andar contra o outro empurra-o (e ninguém fica dentro)", () => {
    const { P, wait } = setup();
    wait(1000, { A: { dz: 1 } });
    const d = Math.hypot(P("A").x - P("B").x, P("A").z - P("B").z);
    expect(d).toBeGreaterThanOrEqual(PLAYER_BODY_RADIUS * 2 - 1e-3);
  });

  it("quem está no chão não empurra (passa-se por cima)", () => {
    const { P, R, world, wait } = setup();
    R("B").downUntil = world.nowMs + 5000;
    wait(600, { A: { dz: 1 } });
    expect(P("A").z).toBeGreaterThan(P("B").z);
  });
});

describe("atravessar a avenida sem carros", () => {
  it("de passeio a passeio, sem perder vidas nem saltar para outro sítio", () => {
    const players = new Map<string, Player>();
    const runtime = new Map<string, PlayerRuntime>();
    const p = new Player();
    Object.assign(p, { id: "A", name: "A", team: "red", x: 0, z: 22.5 });
    players.set("A", p);
    runtime.set("A", newRuntime("u-A"));
    const world: World = { players, runtime, nowMs: 0, events: [], map: { ...BAIRRO_MAP, lanes: [] } };
    let seq = 0;
    const free = (x: number) => {
      for (let z = 22.5; z <= 34; z += 0.1) if (collidesWithAny({ x, z }, PLAYER_RADIUS + 0.02, BAIRRO_MAP.obstacles)) return false;
      return true;
    };
    for (const x0 of [-20, 0, 12]) {
      let x = x0;
      for (let k = 0; !free(x) && k < 60; k++) x = x0 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.5;
      p.x = x;
      p.z = 22.5;
      let last = { x: p.x, z: p.z };
      for (let i = 0; i < 60; i++) {
        enqueueInput(p, runtime.get("A")!, { seq: ++seq, dx: 0, dz: 1, punch: false, kick: false, grab: false, block: false, use: false });
        world.nowMs += TICK_MS;
        tickWorld(world);
        // nunca salta mais do que um passo
        expect(Math.hypot(p.x - last.x, p.z - last.z)).toBeLessThan(PLAYER_SPEED * TICK_DT + 1e-3);
        last = { x: p.x, z: p.z };
      }
      expect(p.z).toBeGreaterThan(33); // passou para o outro lado (avenida até 32,5)
    }
    expect(p.lives).toBe(MAX_LIVES);
  });
});
