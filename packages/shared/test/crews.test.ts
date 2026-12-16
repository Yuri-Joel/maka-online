import { describe, expect, it } from "vitest";
import {
  CREW_MAX_JOINED,
  CREW_MAX_OWNED,
  canCreateCrew,
  canJoinCrew,
  cleanCrewName,
  crewColor,
  crewKey,
  crewNameProblem,
  ffaResult,
  wonMatch,
  type ScoreLine,
} from "../src";

const line = (id: string, kos: number, downs: number, crewId = "", crew = ""): ScoreLine => ({
  uid: id,
  id,
  name: id,
  team: "red",
  kos,
  downs,
  bot: false,
  xp: 0,
  ...(crewId ? { crewId, crew } : {}),
});

describe("grupos", () => {
  it("nomes: 3 a 24, sem palavrões, únicos sem acentos nem maiúsculas", () => {
    expect(crewNameProblem("Os Tribal")).toBeNull();
    expect(crewNameProblem("A Maving")).toBeNull();
    expect(crewNameProblem("A UDC")).toBeNull();
    expect(crewNameProblem("Os Bandidos do Cazenga 2")).toBeNull();
    expect(crewNameProblem("ab")).toBe("short");
    expect(crewNameProblem("x".repeat(25))).toBe("long");
    expect(crewNameProblem("Os <script>")).toBe("chars");
    expect(crewNameProblem("Os Merdas")).toBe("profanity");
    expect(crewKey("A  Máving")).toBe(crewKey("a maving"));
    expect(cleanCrewName("  Os   Tribal ")).toBe("Os Tribal");
    expect(crewColor("abc")).toBe(crewColor("abc"));
  });

  it(`limites: criar ${CREW_MAX_OWNED}, estar em ${CREW_MAX_JOINED}`, () => {
    expect(canCreateCrew(0, 0)).toBeNull();
    expect(canCreateCrew(CREW_MAX_OWNED, CREW_MAX_OWNED)).toBe("limit_owned");
    expect(canCreateCrew(1, CREW_MAX_JOINED)).toBe("limit_joined");
    expect(canJoinCrew(CREW_MAX_JOINED - 1, 3)).toBeNull();
    expect(canJoinCrew(CREW_MAX_JOINED, 3)).toBe("limit_joined");
  });

  it("todos contra todos: o grupo soma os KOs e ganha como um lado; sozinho continua a ganhar como jogador", () => {
    // o solo tem mais KOs que cada um dos Tribal, mas os Tribal somados ganham
    const r = ffaResult([line("solo", 5, 1), line("t1", 3, 2, "c1", "Os Tribal"), line("t2", 3, 2, "c1", "Os Tribal")]);
    expect(r).toEqual({ winner: "crew", winnerCrewId: "c1", winnerCrew: "Os Tribal" });
    expect(wonMatch(r, line("t2", 0, 0, "c1"))).toBe(true);
    expect(wonMatch(r, line("solo", 0, 0))).toBe(false);
    expect(ffaResult([line("solo", 7, 1), line("t1", 3, 2, "c1"), line("t2", 3, 2, "c1")])).toEqual({ winner: "player", winnerId: "solo" });
    expect(ffaResult([line("a", 2, 1), line("b", 2, 1)])).toEqual({ winner: "draw" });
  });
});

describe("grupo contra grupo: quando começa", () => {
  const p = (crewId: string) => ({ crewId, crewName: crewId.toUpperCase() });
  it(`precisa de ${2} grupos com 2 cada; ímpares servem; quem não tem grupo não conta`, async () => {
    const { crewsLobbyStatus } = await import("../src/modes");
    expect(crewsLobbyStatus([p("a"), p("a"), p("b")]).ready).toBe(false);
    expect(crewsLobbyStatus([p("a"), p("a"), p("a"), p("b"), p("b")]).ready).toBe(true);
    expect(crewsLobbyStatus([p("a"), p("a"), p("a"), p("a"), p("")]).ready).toBe(false);
    const st = crewsLobbyStatus([p("b"), p("a"), p("a"), p("a"), p("b"), p("c")]);
    expect(st.crews.map((c) => [c.crewId, c.count])).toEqual([["a", 3], ["b", 2], ["c", 1]]);
    expect(st.readyCrews).toBe(2);
  });
});
