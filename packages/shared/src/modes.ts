/**
 * Modos de jogo (escolhidos por quem cria a sala) e as regras para ganhar.
 *  - team: equipa contra equipa (3 a 6 por equipa). Contagem de 60 s; se no fim uma equipa não tiver
 *    TEAM_MIN_PLAYERS, a sala passa a todos contra todos e avisa toda a gente.
 *  - ffa: todos contra todos, até 12, entrada rápida em qualquer sala aberta.
 *  - squads: até SQUAD_MAX_LEADERS jogadores, cada um com o seu esquadrão de bots (2 a 5, o mesmo para todos),
 *    todos contra todos (cada esquadrão é um lado: o servidor dá-lhe um crewId "esq-N" e o nome do líder).
 * Vidas (`lives`): "infinite" (o padrão: cai-se e volta-se, a partida dura sempre os 5 minutos) ou "limited"
 * (MAX_LIVES, sem vidas fica-se fora; pode acabar antes por último de pé / todos presos).
 * Todas as partidas duram 5 minutos e ganha quem fizer mais KOs (em equipa conta o total da equipa);
 * no empate ganha quem sofreu menos KOs.
 */
import { z } from "zod";
import { TEAMS, type Team } from "./constants";

export const GAME_MODES = ["team", "ffa", "squads", "crews"] as const;
export type GameMode = (typeof GAME_MODES)[number];
/** Sem equipas azul/vermelha à escolha: o padrão é todos contra todos, com os grupos (crews.ts) do mesmo lado. */
export const DEFAULT_MODE: GameMode = "ffa";
/** Modos que o web oferece (o "team" azul/vermelho ficou só no servidor, para salas antigas e testes). */
export const PLAYABLE_MODES = ["crews", "ffa", "squads"] as const satisfies readonly GameMode[];

export const MODE_LABEL: Record<GameMode, string> = {
  team: "Equipa contra equipa",
  ffa: "Todos contra todos",
  squads: "Esquadrões",
  crews: "Grupo contra grupo",
};

/** Lutam todos contra todos (os do mesmo grupo, ou do mesmo esquadrão, do mesmo lado)? */
export function isFreeForAll(mode: GameMode): boolean {
  return mode === "ffa" || mode === "crews" || mode === "squads";
}

/** Vidas: infinitas (o padrão; a partida dura sempre os 5 minutos) ou limitadas (MAX_LIVES). */
export const LIVES_MODES = ["infinite", "limited"] as const;
export type LivesMode = (typeof LIVES_MODES)[number];
export const DEFAULT_LIVES_MODE: LivesMode = "infinite";

// ---------------------------------------------------------------- grupo contra grupo (modo amigos)

/**
 * Grupo contra grupo: só entra quem tem um grupo activo. A partida começa quando houver pelo menos
 * CREWS_MIN_CREWS grupos com CREWS_MIN_PER_CREW jogadores cada (os grupos podem ser desiguais: 3 contra 2, 4 contra 2 contra 3…);
 * a partir daí há CREWS_START_COUNTDOWN_MS para entrar mais gente. Ganha o grupo com mais KOs (ou o último de pé).
 */
export const CREWS_MIN_PER_CREW = 2;
export const CREWS_MIN_CREWS = 2;
export const CREWS_MAX_PLAYERS = 12;
export const CREWS_START_COUNTDOWN_MS = 15_000;
/** O servidor recusa a entrada sem grupo com esta mensagem (o web mostra o ecrã "escolhe um grupo"). */
export const CREW_REQUIRED_ERROR = "crew_required";

export interface CrewsLobbyStatus {
  /** grupos presentes, do maior para o menor */
  crews: Array<{ crewId: string; name: string; count: number }>;
  /** grupos que já têm o mínimo */
  readyCrews: number;
  ready: boolean;
}

export function crewsLobbyStatus(
  players: Iterable<{ crewId: string; crewName: string }>,
  minPerCrew = CREWS_MIN_PER_CREW,
  minCrews = CREWS_MIN_CREWS,
): CrewsLobbyStatus {
  const map = new Map<string, { crewId: string; name: string; count: number }>();
  for (const p of players) {
    if (!p.crewId) continue;
    const c = map.get(p.crewId) ?? { crewId: p.crewId, name: p.crewName, count: 0 };
    c.count++;
    map.set(p.crewId, c);
  }
  const crews = [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const readyCrews = crews.filter((c) => c.count >= minPerCrew).length;
  return { crews, readyCrews, ready: readyCrews >= minCrews };
}

// ---------------------------------------------------------------- equipa contra equipa

export const TEAM_SIZE_MIN = 3;
export const TEAM_SIZE_MAX = 6;
export const TEAM_SIZE_DEFAULT = 4;
/** abaixo disto, no fim da contagem, a sala passa a todos contra todos */
export const TEAM_MIN_PLAYERS = 3;
export const LOBBY_COUNTDOWN_MS = 60_000;

export type LobbyOutcome = { mode: "team" } | { mode: "ffa"; reason: "team_short" };

/** No fim da contagem: começa em equipas, ou passa a todos contra todos se alguma equipa não chegou ao mínimo. */
export function resolveLobby(counts: Record<Team, number>, min = TEAM_MIN_PLAYERS): LobbyOutcome {
  return TEAMS.every((t) => counts[t] >= min) ? { mode: "team" } : { mode: "ffa", reason: "team_short" };
}

/** A contagem acaba antes do tempo quando as duas equipas estão cheias. */
export function lobbyFull(counts: Record<Team, number>, teamSize: number): boolean {
  return TEAMS.every((t) => counts[t] >= teamSize);
}

// ---------------------------------------------------------------- todos contra todos

export const FFA_MAX_PLAYERS = 12;
/** Cores dos lutadores em todos contra todos (cada um a sua, pela ordem de entrada). */
export const FFA_COLORS = [
  "#e11d48", "#0057b8", "#16a34a", "#f59e0b", "#7c3aed", "#0891b2",
  "#db2777", "#65a30d", "#ea580c", "#4f46e5", "#0d9488", "#b45309",
] as const;

/** Nível agrupado de 5 em 5, para a entrada rápida preferir salas com jogadores parecidos. */
export function levelBand(level: number): number {
  return Math.max(0, Math.floor((level - 1) / 5));
}

// ---------------------------------------------------------------- esquadrões (até 4 jogadores, cada um com bots)

/** jogadores (líderes) por sala de esquadrões */
export const SQUAD_MAX_LEADERS = 4;
/** com 2 jogadores, a partida começa daqui a isto (para dar tempo aos outros); com 4, começa já */
export const SQUAD_START_AFTER_MS = 10_000;

export const SQUAD_SIZE_MIN = 2;
export const SQUAD_SIZE_MAX = 5;
export const SQUAD_SIZE_DEFAULT = 3;
/** se ninguém mais entrar neste tempo, um líder bot fica com o lugar do adversário */
export const SQUAD_WAIT_MS = 30_000;
export const BOT_RESPAWN_MS = 10_000;
/**
 * Entrada rápida (sala pública): se ao fim deste tempo houver só um humano, entram bots (uma vez por sala).
 * Os bots são entidades do servidor no estado da sala, não clientes: nunca tiram ninguém da sala.
 */
export const QUICK_FILL_AFTER_MS = 10_000;
export const QUICK_FILL_BOTS = 3;
/** a IA dos bots pensa 10 vezes por segundo */
export const BOT_AI_HZ = 10;
/** atacam o inimigo mais perto até esta distância (m) */
export const BOT_ATTACK_RANGE = 8;
/** apanham objectos até esta distância (m) */
export const BOT_PICKUP_RANGE = 5;

export const BOT_DIFFICULTIES = ["facil", "normal", "dificil"] as const;
export type BotDifficulty = (typeof BOT_DIFFICULTIES)[number];
export const BOT_DIFFICULTY_LABEL: Record<BotDifficulty, string> = { facil: "Fácil", normal: "Normal", dificil: "Difícil" };

export interface BotSkill {
  /** tempo até reagir a um inimigo novo (ms) */
  reactionMs: number;
  /** erro máximo da pontaria ao atirar (graus) */
  aimErrorDeg: number;
  /** probabilidade de defender quando um inimigo vai bater ou atirar */
  blockChance: number;
  /** probabilidade de bater em cada decisão quando está ao alcance */
  attackRate: number;
}

export const BOT_SKILL: Record<BotDifficulty, BotSkill> = {
  facil: { reactionMs: 700, aimErrorDeg: 25, blockChance: 0.15, attackRate: 0.25 },
  normal: { reactionMs: 400, aimErrorDeg: 12, blockChance: 0.35, attackRate: 0.45 },
  dificil: { reactionMs: 200, aimErrorDeg: 4, blockChance: 0.6, attackRate: 0.7 },
};

export const SQUAD_ORDERS = ["follow", "attack", "defend"] as const;
export type SquadOrder = (typeof SQUAD_ORDERS)[number];
export const SQUAD_ORDER_LABEL: Record<SquadOrder, string> = { follow: "Segue-me", attack: "Ataca", defend: "Defende" };

// ---------------------------------------------------------------- opções da sala

export const RoomModeOptionsSchema = z.object({
  mode: z.enum(GAME_MODES).optional(),
  teamSize: z.int().min(TEAM_SIZE_MIN).max(TEAM_SIZE_MAX).optional(),
  squadSize: z.int().min(SQUAD_SIZE_MIN).max(SQUAD_SIZE_MAX).optional(),
  difficulty: z.enum(BOT_DIFFICULTIES).optional(),
  lives: z.enum(LIVES_MODES).optional(),
});

// ---------------------------------------------------------------- pontuação

export interface ScoreLine {
  /** id da conta ("" nos bots) */
  uid: string;
  /** id na sala */
  id: string;
  name: string;
  team: Team;
  kos: number;
  downs: number;
  bot: boolean;
  /** XP ganho nesta partida (0 nos bots) */
  xp: number;
  /** grupo (id e nome) ou vazio */
  crewId?: string;
  crew?: string;
}

export type MatchResult =
  | { winner: Team | "draw" }
  | { winner: "player"; winnerId: string }
  | { winner: "crew"; winnerCrewId: string; winnerCrew: string };

/** Por equipa: soma dos KOs; empate desfeito por menos KOs sofridos. */
export function teamResult(scores: readonly ScoreLine[]): MatchResult {
  const sum = (t: Team, k: "kos" | "downs") => scores.filter((s) => s.team === t).reduce((n, s) => n + s[k], 0);
  const [r, b] = [sum("red", "kos"), sum("blue", "kos")];
  if (r !== b) return { winner: r > b ? "red" : "blue" };
  const [rd, bd] = [sum("red", "downs"), sum("blue", "downs")];
  if (rd !== bd) return { winner: rd < bd ? "red" : "blue" };
  return { winner: "draw" };
}

/**
 * Todos contra todos: cada grupo conta como um lado (KOs somados) e quem joga sozinho é um lado só seu.
 * Ganha o lado com mais KOs; empate desfeito por menos KOs sofridos; senão empate.
 */
export function ffaResult(scores: readonly ScoreLine[]): MatchResult {
  const sides = new Map<string, { kos: number; downs: number; first: ScoreLine }>();
  for (const s of scores) {
    const key = s.crewId ? `c:${s.crewId}` : `p:${s.id}`;
    const side = sides.get(key);
    if (side) {
      side.kos += s.kos;
      side.downs += s.downs;
    } else sides.set(key, { kos: s.kos, downs: s.downs, first: s });
  }
  const sorted = [...sides.values()].sort((a, b) => b.kos - a.kos || a.downs - b.downs);
  const [first, second] = sorted;
  if (!first) return { winner: "draw" };
  if (second && second.kos === first.kos && second.downs === first.downs) return { winner: "draw" };
  const f = first.first;
  return f.crewId ? { winner: "crew", winnerCrewId: f.crewId, winnerCrew: f.crew ?? "" } : { winner: "player", winnerId: f.id };
}

/** Esta linha ganhou? (o jogador vencedor, alguém do grupo vencedor, ou alguém da equipa vencedora) */
export function wonMatch(result: MatchResult, line: Pick<ScoreLine, "id" | "team" | "crewId">): boolean {
  if (result.winner === "player") return result.winnerId === line.id;
  if (result.winner === "crew") return !!line.crewId && result.winnerCrewId === line.crewId;
  return result.winner === line.team;
}

/** Lado de um lutador em todos contra todos: o grupo, ou ele próprio. */
export function ffaSide(p: { id: string; crewId?: string }): string {
  return p.crewId ? `c:${p.crewId}` : `p:${p.id}`;
}

export function matchResult(mode: GameMode, scores: readonly ScoreLine[]): MatchResult {
  return isFreeForAll(mode) ? ffaResult(scores) : teamResult(scores);
}
