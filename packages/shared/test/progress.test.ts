import { describe, expect, it } from "vitest";
import {
  LEVEL_BONUS_MAX,
  MatchResultsBodySchema,
  PROVINCES,
  RankingQuerySchema,
  STREAK_BONUS_MAX,
  XP_KO_FIST,
  XP_KO_MIN,
  XP_PLAYED,
  XP_WIN,
  damageMultiplier,
  koXp,
  levelBonus,
  levelFromXp,
  matchXp,
  streakBonus,
  weekStart,
  xpForLevel,
} from "../src";

describe("XP", () => {
  it("o nível sai do XP e volta a dar o mesmo XP mínimo", () => {
    for (const n of [1, 2, 5, 10, 40]) expect(levelFromXp(xpForLevel(n))).toBe(n);
    expect(levelFromXp(xpForLevel(5) - 1)).toBe(4);
  });

  it("KO: à mão dá o máximo; quanto mais forte a arma, menos XP", () => {
    expect(koXp()).toBe(XP_KO_FIST);
    expect(koXp("catana")).toBeLessThan(koXp("pau"));
    expect(koXp("pau")).toBeLessThan(koXp("faca"));
    expect(koXp("catana")).toBeGreaterThanOrEqual(XP_KO_MIN);
    // nada passa do soco, nem o bidão (fraco)
    expect(koXp("bidao")).toBe(XP_KO_FIST);
    // atirada conta o dano de arremesso
    expect(koXp("faca", true)).toBeLessThan(koXp("faca"));
  });

  it("fim da partida: KOs + jogar + ganhar", () => {
    expect(matchXp(60, "win")).toBe(60 + XP_PLAYED + XP_WIN);
    expect(matchXp(0, "loss")).toBe(XP_PLAYED);
    expect(matchXp(0, "draw")).toBeGreaterThan(XP_PLAYED);
  });
});

describe("letalidade", () => {
  it("sequência: +10% aos 3 KOs, +20% aos 5, e não passa daí", () => {
    expect(streakBonus(0)).toBe(0);
    expect(streakBonus(2)).toBe(0);
    expect(streakBonus(3)).toBeCloseTo(0.1);
    expect(streakBonus(4)).toBeCloseTo(0.1);
    expect(streakBonus(5)).toBeCloseTo(0.2);
    expect(streakBonus(50)).toBe(STREAK_BONUS_MAX);
  });

  it("nível: +1% a cada 5 níveis, até +10%", () => {
    expect(levelBonus(1)).toBe(0);
    expect(levelBonus(5)).toBeCloseTo(0.01);
    expect(levelBonus(24)).toBeCloseTo(0.04);
    expect(levelBonus(50)).toBeCloseTo(0.1);
    expect(levelBonus(99)).toBe(LEVEL_BONUS_MAX);
  });

  it("os dois somam-se: no máximo ×1,3", () => {
    expect(damageMultiplier(1, 0)).toBe(1);
    expect(damageMultiplier(99, 99)).toBeCloseTo(1.3);
  });
});

describe("rankings", () => {
  it("a semana começa à segunda, 00:00 de Luanda", () => {
    // quarta 16/12/2026 10:00 UTC → segunda 14/12 00:00 em Luanda = domingo 13/12 23:00 UTC
    expect(weekStart(new Date("2026-12-16T10:00:00Z")).toISOString()).toBe("2026-12-13T23:00:00.000Z");
    // domingo 20/12 23:30 UTC já é segunda 21/12 00:30 em Luanda
    expect(weekStart(new Date("2026-12-20T23:30:00Z")).toISOString()).toBe("2026-12-20T23:00:00.000Z");
  });

  it("províncias e pedidos", () => {
    expect(PROVINCES).toHaveLength(21);
    expect(RankingQuerySchema.parse({})).toEqual({ period: "week", by: "kos" });
    expect(RankingQuerySchema.safeParse({ province: "lisboa" }).success).toBe(false);
    expect(MatchResultsBodySchema.safeParse({ matchId: "x", mode: "team", players: [{ uid: "a", kos: -1, xp: 0, won: true }] }).success).toBe(false);
  });
});

import { ARREST_LOW_HP, POLICE_LOOK, POLICE_MAX, arrestable, decodeLook, policeLimit } from "../src";

describe("polícia", () => {
  it("1 agente por cada 2 lutadores, pelo menos 1 e no máximo 5", () => {
    expect(policeLimit(0)).toBe(1);
    expect(policeLimit(1)).toBe(1);
    expect(policeLimit(2)).toBe(1);
    expect(policeLimit(3)).toBe(2);
    expect(policeLimit(6)).toBe(3);
    expect(policeLimit(10)).toBe(5);
    expect(policeLimit(12)).toBe(POLICE_MAX);
  });

  it("só se prende quem está no chão ou fraco (e ainda não saiu)", () => {
    expect(arrestable({ hp: 100, out: false }, true)).toBe(true);
    expect(arrestable({ hp: ARREST_LOW_HP, out: false }, false)).toBe(true);
    expect(arrestable({ hp: ARREST_LOW_HP + 1, out: false }, false)).toBe(false);
    expect(arrestable({ hp: 0, out: true }, true)).toBe(false);
  });

  it("a farda é uma aparência válida", () => {
    expect(decodeLook(POLICE_LOOK)).not.toBeNull();
  });
});

describe("multidão aos 100%", () => {
  it("papéis 45/35/20 e o limite de lutadores (os outros fogem)", async () => {
    const { assignRoles, pickRole } = await import("../src");
    expect(pickRole(0.1)).toBe("brawler");
    expect(pickRole(0.5)).toBe("runner");
    expect(pickRole(0.9)).toBe("thrower");
    let seed = 9;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const many = assignRoles(1000, 1000, rand);
    const share = (r: string) => many.filter((x) => x === r).length / 1000;
    expect(share("brawler")).toBeGreaterThan(0.4);
    expect(share("brawler")).toBeLessThan(0.5);
    expect(share("thrower")).toBeGreaterThan(0.15);
    const capped = assignRoles(15, 8, () => 0.1); // todos queriam ser brigões
    expect(capped.filter((r) => r !== "runner")).toHaveLength(8);
  });
});
