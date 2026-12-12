/**
 * Modos de jogo (escolhidos por quem cria a sala) e as regras para ganhar.
 *  - team: equipa contra equipa (3 a 6 por equipa). Contagem de 60 s; se no fim uma equipa não tiver
 *    TEAM_MIN_PLAYERS, a sala passa a todos contra todos e avisa toda a gente.
 *  - ffa: todos contra todos, até 12, entrada rápida em qualquer sala aberta.
 *  - squads: 1 contra 1, cada um com um esquadrão de bots (2 a 5, o mesmo dos dois lados).
 * Todas as partidas duram 5 minutos e ganha quem fizer mais KOs (em equipa conta o total da equipa);
 * no empate ganha quem sofreu menos KOs.
 */
import { z } from "zod";
import { TEAMS, type Team } from "./constants";

export const GAME_MODES = ["team", "ffa", "squads"] as const;
export type GameMode = (typeof GAME_MODES)[number];
export const DEFAULT_MODE: GameMode = "team";

export const MODE_LABEL: Record<GameMode, string> = {
  team: "Equipa contra equipa",
  ffa: "Todos contra todos",
  squads: "1 contra 1 com esquadrões",
};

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

// ---------------------------------------------------------------- esquadrões (1 contra 1 com bots)

export const SQUAD_SIZE_MIN = 2;
export const SQUAD_SIZE_MAX = 5;
export const SQUAD_SIZE_DEFAULT = 3;
/** se o segundo jogador não entrar neste tempo, um líder bot toma o lugar dele */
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
}

export type MatchResult =
  | { winner: Team | "draw" }
  | { winner: "player"; winnerId: string };

/** Por equipa: soma dos KOs; empate desfeito por menos KOs sofridos. */
export function teamResult(scores: readonly ScoreLine[]): MatchResult {
  const sum = (t: Team, k: "kos" | "downs") => scores.filter((s) => s.team === t).reduce((n, s) => n + s[k], 0);
  const [r, b] = [sum("red", "kos"), sum("blue", "kos")];
  if (r !== b) return { winner: r > b ? "red" : "blue" };
  const [rd, bd] = [sum("red", "downs"), sum("blue", "downs")];
  if (rd !== bd) return { winner: rd < bd ? "red" : "blue" };
  return { winner: "draw" };
}

/** Todos contra todos: quem fez mais KOs; empate desfeito por menos KOs sofridos; senão empate. */
export function ffaResult(scores: readonly ScoreLine[]): MatchResult {
  const sorted = [...scores].sort((a, b) => b.kos - a.kos || a.downs - b.downs);
  const [first, second] = sorted;
  if (!first) return { winner: "draw" };
  if (second && second.kos === first.kos && second.downs === first.downs) return { winner: "draw" };
  return { winner: "player", winnerId: first.id };
}

export function matchResult(mode: GameMode, scores: readonly ScoreLine[]): MatchResult {
  return mode === "ffa" ? ffaResult(scores) : teamResult(scores);
}
