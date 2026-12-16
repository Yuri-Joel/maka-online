/**
 * Grupos (crews): qualquer jogador cria o seu ("Os Tribal", "A Maving", "A UDC"…) e os outros entram.
 * Já não há equipa azul e vermelha à escolha: numa partida, quem é do mesmo grupo luta do mesmo lado
 * (não se magoam, a mira não os escolhe e os KOs somam-se); toda a gente de fora é inimiga.
 * - Cada jogador cria no máximo CREW_MAX_OWNED grupos e está em no máximo CREW_MAX_JOINED (contando os seus).
 * - Joga-se por um grupo de cada vez: o "activo" (vai no bilhete de jogo). Sem grupo activo, joga-se sozinho.
 * - Nome: 3 a 24 caracteres, único sem distinguir maiúsculas nem acentos, sem palavrões.
 */
import { z } from "zod";
import { badWordsProblem, nicknameKey } from "./nickname";

export const CREW_MAX_OWNED = 2;
export const CREW_MAX_JOINED = 5;
export const CREW_MAX_MEMBERS = 50;
export const CREW_NAME_MIN = 3;
export const CREW_NAME_MAX = 24;
export const CREW_SEARCH_MIN = 2;
export const CREW_SEARCH_LIMIT = 20;
const CREW_NAME_RE = /^[\p{L}\p{N} _.'-]+$/u;

export type CrewNameProblem = "short" | "long" | "chars" | "profanity" | "reserved";

/** Chave da unicidade: "A Maving" e "a  máving" dão o mesmo. */
export function crewKey(name: string): string {
  return nicknameKey(name);
}

/** Nome arrumado: sem espaços a mais. */
export function cleanCrewName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

export function crewNameProblem(raw: string): CrewNameProblem | null {
  const name = cleanCrewName(raw);
  const len = [...name].length;
  if (len < CREW_NAME_MIN) return "short";
  if (len > CREW_NAME_MAX) return "long";
  if (!CREW_NAME_RE.test(name)) return "chars";
  return badWordsProblem(name);
}

export const CREW_PROBLEM_TEXT: Record<CrewNameProblem | "taken" | "limit_owned" | "limit_joined" | "full", string> = {
  short: `O nome do grupo tem de ter pelo menos ${CREW_NAME_MIN} caracteres.`,
  long: `O nome do grupo pode ter no máximo ${CREW_NAME_MAX} caracteres.`,
  chars: "Usa só letras, números, espaço e _ . ' -.",
  profanity: "Esse nome não pode ser usado. Escolhe outro.",
  reserved: "Esse nome está reservado. Escolhe outro.",
  taken: "Já existe um grupo com esse nome.",
  limit_owned: `Só podes criar ${CREW_MAX_OWNED} grupos.`,
  limit_joined: `Só podes estar em ${CREW_MAX_JOINED} grupos. Sai de um primeiro.`,
  full: `Esse grupo já tem ${CREW_MAX_MEMBERS} membros.`,
};

/** Posso criar mais um grupo? */
export function canCreateCrew(owned: number, joined: number): "limit_owned" | "limit_joined" | null {
  if (owned >= CREW_MAX_OWNED) return "limit_owned";
  if (joined >= CREW_MAX_JOINED) return "limit_joined";
  return null;
}

/** Posso entrar em mais um grupo? */
export function canJoinCrew(joined: number, members: number): "limit_joined" | "full" | null {
  if (joined >= CREW_MAX_JOINED) return "limit_joined";
  if (members >= CREW_MAX_MEMBERS) return "full";
  return null;
}

export const CrewNameSchema = z
  .string()
  .transform(cleanCrewName)
  .refine((n) => crewNameProblem(n) === null, { message: "nome de grupo inválido" });

export const CrewCardSchema = z.object({
  id: z.string(),
  name: z.string(),
  ownerId: z.string(),
  ownerName: z.string(),
  members: z.int(),
  /** a minha relação com o grupo */
  role: z.enum(["owner", "member", "none"]),
});
export type CrewCard = z.infer<typeof CrewCardSchema>;

/** GET /crews: os meus grupos, o activo e os limites */
export const MyCrewsResponseSchema = z.object({
  crews: z.array(CrewCardSchema),
  activeCrewId: z.string().nullable(),
  owned: z.int(),
  joined: z.int(),
  maxOwned: z.int(),
  maxJoined: z.int(),
});
export type MyCrewsResponse = z.infer<typeof MyCrewsResponseSchema>;

export const CrewSearchResponseSchema = z.object({ crews: z.array(CrewCardSchema) });
export type CrewSearchResponse = z.infer<typeof CrewSearchResponseSchema>;

export const CreateCrewBodySchema = z.object({ name: CrewNameSchema });
export type CreateCrewBody = z.infer<typeof CreateCrewBodySchema>;

/** PUT /me/crew: por que grupo jogo (null = sozinho) */
export const SetActiveCrewBodySchema = z.object({ crewId: z.string().min(1).max(64).nullable() });
export type SetActiveCrewBody = z.infer<typeof SetActiveCrewBodySchema>;

/** Membros de um grupo (GET /crews/:id) */
export const CrewDetailResponseSchema = z.object({
  crew: CrewCardSchema,
  members: z.array(z.object({ id: z.string(), nickname: z.string(), owner: z.boolean() })),
});
export type CrewDetailResponse = z.infer<typeof CrewDetailResponseSchema>;

/** Grupo no bilhete de jogo (claim `crew`) e no estado da sala */
export const CrewClaimSchema = z.object({ id: z.string().min(1).max(64), name: z.string().min(1).max(CREW_NAME_MAX) });
export type CrewClaim = z.infer<typeof CrewClaimSchema>;

/** Cor estável de um grupo (todos os membros com a mesma cor em todos contra todos). */
export const CREW_COLORS = ["#e11d48", "#0057b8", "#16a34a", "#f59e0b", "#7c3aed", "#0891b2", "#db2777", "#65a30d", "#ea580c", "#4f46e5"] as const;
export function crewColor(crewId: string): string {
  let h = 0;
  for (let i = 0; i < crewId.length; i++) h = (h * 31 + crewId.charCodeAt(i)) >>> 0;
  return CREW_COLORS[h % CREW_COLORS.length]!;
}

/** POST /crews/:id/invite: convidar um amigo para o grupo (só membros; só a amigos; 1 a cada CREW_INVITE_COOLDOWN_MS) */
export const CrewInviteBodySchema = z.object({ playerId: z.string().min(1).max(64) });
export type CrewInviteBody = z.infer<typeof CrewInviteBodySchema>;
export const CREW_INVITE_COOLDOWN_MS = 5_000;
