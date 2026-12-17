import { describe, expect, it } from "vitest";
import {
  JoinOptionsSchema,
  ffaResult,
  levelBand,
  lobbyFull,
  matchResult,
  resolveLobby,
  teamResult,
  type ScoreLine,
} from "../src";

const line = (id: string, team: "red" | "blue", kos: number, downs: number): ScoreLine => ({
  uid: id,
  id,
  name: id,
  team,
  kos,
  downs,
  bot: false,
  xp: 0,
});

describe("passagem de modo no fim da contagem", () => {
  it("as duas equipas com o mínimo: começa em equipas", () => {
    expect(resolveLobby({ red: 3, blue: 3 })).toEqual({ mode: "team" });
    expect(resolveLobby({ red: 6, blue: 4 })).toEqual({ mode: "team" });
  });
  it("uma equipa abaixo do mínimo: todos contra todos", () => {
    expect(resolveLobby({ red: 3, blue: 2 })).toEqual({ mode: "ffa", reason: "team_short" });
    expect(resolveLobby({ red: 0, blue: 5 })).toEqual({ mode: "ffa", reason: "team_short" });
    expect(resolveLobby({ red: 1, blue: 1 })).toEqual({ mode: "ffa", reason: "team_short" });
  });
  it("a contagem acaba mais cedo com as duas equipas cheias", () => {
    expect(lobbyFull({ red: 4, blue: 4 }, 4)).toBe(true);
    expect(lobbyFull({ red: 4, blue: 3 }, 4)).toBe(false);
  });
});

describe("quem ganha", () => {
  it("equipa: total de KOs; empate desfeito por menos KOs sofridos", () => {
    expect(teamResult([line("a", "red", 3, 1), line("b", "blue", 2, 0), line("c", "blue", 0, 4)])).toEqual({ winner: "red" });
    expect(teamResult([line("a", "red", 2, 3), line("b", "blue", 2, 1)])).toEqual({ winner: "blue" });
    expect(teamResult([line("a", "red", 1, 1), line("b", "blue", 1, 1)])).toEqual({ winner: "draw" });
  });
  it("todos contra todos: o jogador com mais KOs", () => {
    expect(ffaResult([line("a", "red", 2, 0), line("b", "red", 5, 3), line("c", "blue", 5, 4)])).toEqual({
      winner: "player",
      winnerId: "b",
    });
    expect(ffaResult([line("a", "red", 2, 1), line("b", "blue", 2, 1)])).toEqual({ winner: "draw" });
    expect(ffaResult([])).toEqual({ winner: "draw" });
    // esquadrões: cada esquadrão é um lado (crewId "esq-N"); somam-se os KOs do líder e dos bots
    const sq = (id: string, esq: string, kos: number) => ({ ...line(id, "red", kos, 0), crewId: esq, crew: esq });
    expect(matchResult("squads", [sq("a", "esq-1", 1), sq("a1", "esq-1", 2), sq("b", "esq-2", 2), sq("c", "esq-3", 0)])).toMatchObject({
      winner: "crew",
      winnerCrewId: "esq-1",
    });
  });
});

describe("opções da sala", () => {
  it("tamanhos dentro dos limites", () => {
    expect(JoinOptionsSchema.safeParse({ mode: "team", teamSize: 6 }).success).toBe(true);
    expect(JoinOptionsSchema.safeParse({ mode: "team", teamSize: 7 }).success).toBe(false);
    expect(JoinOptionsSchema.safeParse({ mode: "squads", squadSize: 1 }).success).toBe(false);
    expect(JoinOptionsSchema.safeParse({ mode: "squads", squadSize: 5, difficulty: "dificil" }).success).toBe(true);
    expect(JoinOptionsSchema.safeParse({ mode: "x" }).success).toBe(false);
  });
  it("níveis agrupados de 5 em 5", () => {
    expect([1, 5, 6, 10, 11].map(levelBand)).toEqual([0, 0, 1, 1, 2]);
  });
});
