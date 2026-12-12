/**
 * Rankings (semana e geral, por KOs ou por XP, com filtro de província) e o resultado da partida
 * que o game-server envia à api.
 */
import { z } from "zod";
import { GAME_MODES } from "./modes";

/** As 21 províncias de Angola (divisão de 2024). O id vai para a base de dados; o nome é o que se mostra. */
export const PROVINCES = [
  { id: "bengo", name: "Bengo" },
  { id: "benguela", name: "Benguela" },
  { id: "bie", name: "Bié" },
  { id: "cabinda", name: "Cabinda" },
  { id: "cuando", name: "Cuando" },
  { id: "cubango", name: "Cubango" },
  { id: "cuanza_norte", name: "Cuanza Norte" },
  { id: "cuanza_sul", name: "Cuanza Sul" },
  { id: "cunene", name: "Cunene" },
  { id: "huambo", name: "Huambo" },
  { id: "huila", name: "Huíla" },
  { id: "icolo_e_bengo", name: "Ícolo e Bengo" },
  { id: "luanda", name: "Luanda" },
  { id: "lunda_norte", name: "Lunda Norte" },
  { id: "lunda_sul", name: "Lunda Sul" },
  { id: "malanje", name: "Malanje" },
  { id: "moxico", name: "Moxico" },
  { id: "moxico_leste", name: "Moxico Leste" },
  { id: "namibe", name: "Namibe" },
  { id: "uige", name: "Uíge" },
  { id: "zaire", name: "Zaire" },
] as const;
export type ProvinceId = (typeof PROVINCES)[number]["id"];
export const PROVINCE_IDS = PROVINCES.map((p) => p.id) as unknown as readonly [ProvinceId, ...ProvinceId[]];
export const ProvinceSchema = z.enum(PROVINCE_IDS);

export function provinceName(id: string | null | undefined): string {
  return PROVINCES.find((p) => p.id === id)?.name ?? "";
}

/** PUT /me/province: null tira a província. */
export const UpdateProvinceBodySchema = z.object({ province: ProvinceSchema.nullable() });
export type UpdateProvinceBody = z.infer<typeof UpdateProvinceBodySchema>;

export const RANKING_PERIODS = ["week", "all"] as const;
export type RankingPeriod = (typeof RANKING_PERIODS)[number];
export const RANKING_METRICS = ["kos", "xp"] as const;
export type RankingMetric = (typeof RANKING_METRICS)[number];
export const RANKING_LIMIT = 50;

/** GET /rankings?period=week&by=kos&province=luanda */
export const RankingQuerySchema = z.object({
  period: z.enum(RANKING_PERIODS).default("week"),
  by: z.enum(RANKING_METRICS).default("kos"),
  province: ProvinceSchema.optional(),
});
export type RankingQuery = z.infer<typeof RankingQuerySchema>;

export const RankingEntrySchema = z.object({
  rank: z.int().min(1),
  playerId: z.string(),
  nickname: z.string(),
  level: z.int(),
  province: z.string().nullable(),
  value: z.int(),
});
export type RankingEntry = z.infer<typeof RankingEntrySchema>;

export const RankingResponseSchema = z.object({
  period: z.enum(RANKING_PERIODS),
  by: z.enum(RANKING_METRICS),
  province: z.string().nullable(),
  /** início da semana (ISO), quando period = week */
  since: z.string().nullable(),
  entries: z.array(RankingEntrySchema),
  /** o meu lugar, se tenho sessão e já pontuei */
  me: RankingEntrySchema.nullable(),
});
export type RankingResponse = z.infer<typeof RankingResponseSchema>;

/** A semana dos rankings começa à segunda-feira, 00:00 em Luanda (UTC+1, sem hora de verão). */
export const RANKING_TZ_OFFSET_MS = 60 * 60 * 1000;

export function weekStart(now: Date): Date {
  const local = new Date(now.getTime() + RANKING_TZ_OFFSET_MS);
  const daysSinceMonday = (local.getUTCDay() + 6) % 7;
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - daysSinceMonday * 86_400_000;
  return new Date(midnight - RANKING_TZ_OFFSET_MS);
}

/** game-server → api, POST /internal/match-results (Bearer: token de serviço). Só jogadores com conta, sem bots. */
export const MatchResultsBodySchema = z.object({
  /** único por partida (id da sala + instante do fim): a mesma partida não conta duas vezes */
  matchId: z.string().min(1).max(100),
  mode: z.enum(GAME_MODES),
  players: z
    .array(
      z.object({
        uid: z.string().min(1),
        kos: z.int().min(0).max(1000),
        xp: z.int().min(0).max(5000),
        won: z.boolean(),
      }),
    )
    .max(12),
});
export type MatchResultsBody = z.infer<typeof MatchResultsBodySchema>;
