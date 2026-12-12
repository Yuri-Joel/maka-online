import { describe, expect, it } from "vitest";
import { FILA_MAP, ITEMS, SWAP_MS, TICK_MS, type InputMessage } from "@maka/shared";
import { Player, WeaponDrop } from "../src/rooms/StreetState";
import { createArsenal, tickArsenal } from "../src/rooms/arsenal";
import { applyDamage, enqueueInput, newRuntime, tickWorld, type PlayerRuntime, type World } from "../src/rooms/sim";

function setup() {
  const players = new Map<string, Player>();
  const runtime = new Map<string, PlayerRuntime>();
  const world: World = { players, runtime, nowMs: 1000, events: [], map: FILA_MAP, throws: [], items: [] };
  const a = Object.assign(new Player(), { id: "a", name: "a", team: "red", x: 0, z: 0, dir: 0 });
  const b = Object.assign(new Player(), { id: "b", name: "b", team: "blue", x: 0, z: 1.1, dir: Math.PI });
  players.set("a", a);
  players.set("b", b);
  runtime.set("a", newRuntime("a"));
  runtime.set("b", newRuntime("b"));
  const drops = new Map<string, WeaponDrop>();
  const ars = createArsenal(FILA_MAP, drops);
  drops.clear(); // sem os objectos fixos do mapa
  let seq = 0;
  const input = (id: string, o: Partial<InputMessage> = {}) =>
    enqueueInput(players.get(id)!, runtime.get(id)!, { seq: ++seq, dx: 0, dz: 0, punch: false, grab: false, block: false, use: false, ...o });
  const tick = () => {
    world.nowMs += TICK_MS;
    tickWorld(world);
    tickArsenal(world, ars);
  };
  return { world, a, b, rtA: runtime.get("a")!, input, tick, drops };
}

describe("inventário no servidor", () => {
  it("R troca o lugar activo; durante 0,25 s não se bate, depois bate-se com o objecto novo", () => {
    const s = setup();
    Object.assign(s.a, { weapon: "pedra", weaponCount: 1, pocket: "catana", pocketUses: 6, pocketCount: 1 });
    s.input("a", { swap: true });
    s.tick();
    expect(s.a.weapon).toBe("catana");
    expect(s.a.pocket).toBe("pedra");
    expect(s.world.items!.some((e) => e.type === "swap_slot" && e.kind === "catana")).toBe(true);
    // logo a seguir: o soco é ignorado
    s.input("a", { punch: true });
    s.tick();
    expect(s.rtA.action).toBeNull();
    // passados os 0,25 s já bate (com a catana)
    for (let t = 0; t < SWAP_MS / TICK_MS; t++) s.tick();
    s.input("a", { punch: true });
    s.tick();
    expect(s.rtA.action?.kind).toBe("punch_l");
    for (let t = 0; t < 8; t++) s.tick();
    expect(s.b.hp).toBeLessThanOrEqual(100 - ITEMS.catana.melee!.damage);
  });

  it("Espaço com o escudo guardado: troca primeiro e só defende passados 0,25 s", () => {
    const s = setup();
    Object.assign(s.a, { weapon: "faca", weaponUses: 8, weaponCount: 1, pocket: "tabua", pocketUses: 7, pocketCount: 1 });
    s.input("a", { block: true });
    s.tick();
    expect(s.a.weapon).toBe("tabua");
    expect(s.rtA.blocking).toBe(false);
    for (let t = 0; t < SWAP_MS / TICK_MS + 1; t++) {
      s.input("a", { block: true });
      s.tick();
    }
    expect(s.rtA.blocking).toBe(true);
  });

  it("G larga o activo no chão; quem o apanha fica com as utilizações que tinha", () => {
    const s = setup();
    Object.assign(s.a, { weapon: "pau", weaponUses: 2, weaponCount: 1 });
    s.input("a", { drop: true });
    s.tick();
    expect(s.a.weapon).toBe("");
    const pau = [...s.drops.values()].find((d) => d.kind === "pau")!;
    expect(pau).toBeTruthy();
    Object.assign(s.b, { x: pau.x, z: pau.z + 0.3 });
    s.input("b", { use: true });
    s.tick();
    expect(s.b.weapon).toBe("pau");
    expect(s.b.weaponUses).toBe(2);
  });

  it("KO: os dois lugares caem ao chão (as 3 pedras uma a uma)", () => {
    const s = setup();
    Object.assign(s.b, { weapon: "pedra", weaponCount: 3, pocket: "faca", pocketUses: 5, pocketCount: 1 });
    applyDamage(s.b, s.world.runtime.get("b")!, 200, s.world.nowMs);
    s.tick();
    expect(s.b.weapon).toBe("");
    expect(s.b.pocket).toBe("");
    const kinds = [...s.drops.values()].map((d) => d.kind).sort();
    expect(kinds).toEqual(["faca", "pedra", "pedra", "pedra"]);
  });
});
