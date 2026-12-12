import { describe, expect, it } from "vitest";
import { BAIRRO_MAP, FILA_MAP } from "@maka/shared";
import { Player } from "../src/rooms/StreetState";
import { createArsenal, tickArsenal } from "../src/rooms/arsenal";
import { newRuntime, tickWorld, type World } from "../src/rooms/sim";

describe("nascer", () => {
  it("ninguém fica com um objecto sem carregar em E (mesmo a nascer em cima dele)", () => {
    void FILA_MAP;
    const players = new Map<string, Player>();
    const runtime = new Map();
    const p = new Player();
    Object.assign(p, { id: "A", name: "A", team: "red", x: -8, z: -2.5 });
    players.set("A", p);
    runtime.set("A", newRuntime("u"));
    const world: World = { players, runtime, nowMs: 0, events: [], map: BAIRRO_MAP };
    const ars = createArsenal(BAIRRO_MAP, new Map());
    for (let i = 0; i < 40; i++) {
      world.nowMs += 50;
      tickWorld(world);
      tickArsenal(world, ars);
    }
    expect(p.weapon).toBe("");
    expect(p.pocket).toBe("");
  });
});
