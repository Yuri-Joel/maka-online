import { describe, expect, it } from "vitest";
import { newAimTracker, throwAim, trackAim, ITEMS } from "../src";

const deg = (r: number) => (r * 180) / Math.PI;

describe("mira assistida do arremesso", () => {
  it("diagonal sem ninguém: vai exactamente para onde se olha", () => {
    const a = throwAim({ x: 0, z: 0 }, Math.PI / 4, "pedra", [], []);
    expect(a).toEqual({ dir: Math.PI / 4, targetId: null });
  });

  it("inimigo a 20° da diagonal: aponta para a posição actual dele", () => {
    const r = 8;
    const ang = Math.PI / 4 + (20 * Math.PI) / 180;
    const e = { id: "e", x: Math.sin(ang) * r, z: Math.cos(ang) * r };
    const a = throwAim({ x: 0, z: 0 }, Math.PI / 4, "pedra", [e], []);
    expect(a.targetId).toBe("e");
    expect(deg(a.dir)).toBeCloseTo(65, 5);
  });

  it("fora do cone (30°), longe demais ou atrás de uma parede: ignora", () => {
    const at = (deg2: number, r: number) => ({ id: "e", x: Math.sin((deg2 * Math.PI) / 180) * r, z: Math.cos((deg2 * Math.PI) / 180) * r });
    expect(throwAim({ x: 0, z: 0 }, 0, "pedra", [at(30, 5)], []).targetId).toBeNull();
    expect(throwAim({ x: 0, z: 0 }, 0, "pedra", [at(0, ITEMS.pedra.thrown.range + 1)], []).targetId).toBeNull();
    const wall = { x: 0, z: 3, width: 4, depth: 0.3 };
    expect(throwAim({ x: 0, z: 0 }, 0, "pedra", [at(0, 6)], [wall]).targetId).toBeNull();
  });

  it("o mais perto ganha", () => {
    const a = throwAim({ x: 0, z: 0 }, 0, "pedra", [{ id: "longe", x: 0, z: 9 }, { id: "perto", x: 1, z: 4 }], []);
    expect(a.targetId).toBe("perto");
  });

  it("largar W e D quase juntos mantém a diagonal; ficar na recta mais tempo não", () => {
    const t = newAimTracker();
    trackAim(t, 0.7, 0.7, 0);
    trackAim(t, 0, 1, 50); // largou o D primeiro
    expect(deg(trackAim(t, 0, 0, 100))).toBeCloseTo(45, 5);
    const u = newAimTracker();
    trackAim(u, 0.7, 0.7, 0);
    trackAim(u, 0, 1, 50);
    trackAim(u, 0, 1, 300);
    expect(deg(trackAim(u, 0, 0, 350))).toBeCloseTo(0, 5);
  });
});
