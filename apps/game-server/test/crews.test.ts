import { describe, expect, it } from "vitest";
import { Player } from "../src/rooms/StreetState";
import { allies, canHurt } from "../src/rooms/sim";

const p = (id: string, crewId = "") => Object.assign(new Player(), { id, crewId, crewName: crewId ? "Os Tribal" : "" });

describe("grupos na sala", () => {
  it("todos contra todos: do mesmo grupo são aliados (não se magoam); sem grupo ou de grupos diferentes, inimigos", () => {
    const w = { ffa: true };
    expect(allies(w, p("a", "c1"), p("b", "c1"))).toBe(true);
    expect(canHurt(w, p("a", "c1"), p("b", "c1"))).toBe(false);
    expect(canHurt({ ...w, friendlyFire: true }, p("a", "c1"), p("b", "c1"))).toBe(true);
    expect(allies(w, p("a", "c1"), p("b", "c2"))).toBe(false);
    expect(allies(w, p("a"), p("b"))).toBe(false);
    expect(allies(w, p("a", "c1"), p("b"))).toBe(false);
  });
});
