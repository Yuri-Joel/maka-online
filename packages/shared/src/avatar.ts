/**
 * Aparência do lutador: corpo, tom de pele, camisola, calças, chapéu, calçado e onde aparece a cor da equipa.
 * As opções e os níveis a que se desbloqueiam estão aqui (o servidor valida, o cliente mostra).
 * A api guarda a escolha (AvatarConfig) e põe-na no bilhete de jogo em forma curta (encodeLook); o game-server
 * passa-a aos outros jogadores no estado (Player.look).
 */
import { z } from "zod";

interface Option {
  id: string;
  /** nome para o jogador */
  label: string;
  /** nível a partir do qual se pode usar (1 = desde o início) */
  level: number;
}

export interface BodyOption extends Option {
  sex: "male" | "female";
  /** largura (x, z) e altura (y) relativas */
  build: { w: number; h: number };
}
export interface ColorOption extends Option {
  color: string;
}
export type HatKind = "bone" | "chapeu" | "gorro" | "lenco" | "chifres";
export interface HatOption extends Option {
  kind: HatKind | null;
  color: string;
}
export type FootwearKind = "chinelos" | "tenis";
export interface FootwearOption extends Option {
  kind: FootwearKind;
  color: string;
}

export const AVATAR_BODIES = [
  { id: "homem", label: "Homem", level: 1, sex: "male", build: { w: 1, h: 1 } },
  { id: "homem_magro", label: "Homem magro", level: 1, sex: "male", build: { w: 0.9, h: 1.03 } },
  { id: "homem_forte", label: "Homem forte", level: 1, sex: "male", build: { w: 1.13, h: 0.99 } },
  { id: "mulher", label: "Mulher", level: 1, sex: "female", build: { w: 1, h: 1 } },
  { id: "mulher_magra", label: "Mulher magra", level: 1, sex: "female", build: { w: 0.92, h: 1.02 } },
  { id: "mulher_forte", label: "Mulher forte", level: 1, sex: "female", build: { w: 1.1, h: 0.99 } },
] as const satisfies readonly BodyOption[];

export const SKIN_TONES = [
  { id: "pele1", label: "Muito escura", level: 1, color: "#3b2219" },
  { id: "pele2", label: "Escura", level: 1, color: "#5a3424" },
  { id: "pele3", label: "Morena escura", level: 1, color: "#7a4a32" },
  { id: "pele4", label: "Morena", level: 1, color: "#9a6545" },
  { id: "pele5", label: "Mulata", level: 1, color: "#b98261" },
  { id: "pele6", label: "Clara", level: 1, color: "#e0b494" },
] as const satisfies readonly ColorOption[];

export const SHIRTS = [
  { id: "branca", label: "Branca", level: 1, color: "#f1f5f9" },
  { id: "preta", label: "Preta", level: 1, color: "#1f2937" },
  { id: "cinza", label: "Cinzenta", level: 1, color: "#6b7280" },
  { id: "amarela", label: "Amarela", level: 1, color: "#facc15" },
  { id: "verde", label: "Verde", level: 1, color: "#16a34a" },
  { id: "laranja", label: "Laranja", level: 2, color: "#f97316" },
  { id: "roxa", label: "Roxa", level: 3, color: "#7c3aed" },
  { id: "rosa", label: "Rosa", level: 4, color: "#ec4899" },
  { id: "dourada", label: "Dourada", level: 8, color: "#d4a017" },
] as const satisfies readonly ColorOption[];

export const PANTS = [
  { id: "ganga", label: "Ganga", level: 1, color: "#25456b" },
  { id: "preta", label: "Pretas", level: 1, color: "#1f2937" },
  { id: "caqui", label: "Caqui", level: 1, color: "#8b7d5a" },
  { id: "cinza", label: "Cinzentas", level: 1, color: "#4b5563" },
  { id: "castanha", label: "Castanhas", level: 2, color: "#5a4a3a" },
  { id: "camuflado", label: "Verde tropa", level: 5, color: "#4d5d2f" },
  { id: "branca", label: "Brancas", level: 7, color: "#e5e7eb" },
] as const satisfies readonly ColorOption[];

export const HATS = [
  { id: "nenhum", label: "Sem chapéu", level: 1, kind: null, color: "#000000" },
  { id: "bone_preto", label: "Boné preto", level: 1, kind: "bone", color: "#111827" },
  { id: "bone_branco", label: "Boné branco", level: 1, kind: "bone", color: "#f1f5f9" },
  { id: "gorro", label: "Gorro", level: 2, kind: "gorro", color: "#166534" },
  { id: "lenco", label: "Lenço", level: 3, kind: "lenco", color: "#dc2626" },
  { id: "chifres", label: "Chifres", level: 6, kind: "chifres", color: "#e8dcc0" },
  { id: "chapeu_palha", label: "Chapéu de palha", level: 5, kind: "chapeu", color: "#d6b46a" },
  { id: "bone_dourado", label: "Boné dourado", level: 10, kind: "bone", color: "#d4a017" },
] as const satisfies readonly HatOption[];

export const FOOTWEAR = [
  { id: "chinelos_azuis", label: "Chinelos azuis", level: 1, kind: "chinelos", color: "#1d4ed8" },
  { id: "chinelos_vermelhos", label: "Chinelos vermelhos", level: 1, kind: "chinelos", color: "#b91c1c" },
  { id: "tenis_brancos", label: "Ténis brancos", level: 1, kind: "tenis", color: "#e5e7eb" },
  { id: "tenis_pretos", label: "Ténis pretos", level: 1, kind: "tenis", color: "#111111" },
  { id: "tenis_amarelos", label: "Ténis amarelos", level: 4, kind: "tenis", color: "#f2c200" },
  { id: "tenis_vermelhos", label: "Ténis vermelhos", level: 6, kind: "tenis", color: "#d62828" },
] as const satisfies readonly FootwearOption[];

/** Onde aparece a cor da equipa numa partida (o resto fica com as cores escolhidas). */
export const ACCENTS = [
  { id: "camisola", label: "Camisola", level: 1 },
  { id: "calcas", label: "Calças", level: 1 },
  { id: "calcado", label: "Calçado", level: 1 },
  { id: "chapeu", label: "Chapéu (precisa de chapéu)", level: 1 },
] as const satisfies readonly Option[];

type Ids<T extends readonly { id: string }[]> = T[number]["id"];
const ids = <T extends readonly { id: string }[]>(list: T) => list.map((o) => o.id) as [Ids<T>, ...Ids<T>[]];

export const AvatarConfigSchema = z
  .object({
    body: z.enum(ids(AVATAR_BODIES)),
    skin: z.enum(ids(SKIN_TONES)),
    shirt: z.enum(ids(SHIRTS)),
    pants: z.enum(ids(PANTS)),
    hat: z.enum(ids(HATS)),
    footwear: z.enum(ids(FOOTWEAR)),
    accent: z.enum(ids(ACCENTS)),
  })
  .refine((a) => a.accent !== "chapeu" || a.hat !== "nenhum", {
    message: "a cor da equipa no chapéu precisa de um chapéu",
    path: ["accent"],
  });
export type AvatarConfig = z.infer<typeof AvatarConfigSchema>;
export type AvatarPart = keyof AvatarConfig;

export const DEFAULT_AVATAR: AvatarConfig = {
  body: "homem",
  skin: "pele2",
  shirt: "branca",
  pants: "ganga",
  hat: "nenhum",
  footwear: "chinelos_azuis",
  accent: "camisola",
};

/** Todas as opções de cada parte, pela ordem em que aparecem no ecrã. */
export const AVATAR_OPTIONS = {
  body: AVATAR_BODIES,
  skin: SKIN_TONES,
  shirt: SHIRTS,
  pants: PANTS,
  hat: HATS,
  footwear: FOOTWEAR,
  accent: ACCENTS,
} as const satisfies Record<AvatarPart, readonly Option[]>;

export const AVATAR_PARTS = Object.keys(AVATAR_OPTIONS) as AvatarPart[];

function optionOf(part: AvatarPart, id: string): Option | undefined {
  return (AVATAR_OPTIONS[part] as readonly Option[]).find((o) => o.id === id);
}

/** Partes que o jogador escolheu e que ainda não desbloqueou no nível dele. Vazio = pode usar. */
export function lockedParts(cfg: AvatarConfig, level: number): AvatarPart[] {
  return AVATAR_PARTS.filter((p) => (optionOf(p, cfg[p])?.level ?? Infinity) > level);
}

/** Lutador ao calhas, só com o que já está desbloqueado. */
export function randomAvatar(level: number, rand: () => number = Math.random): AvatarConfig {
  const pick = (part: AvatarPart) => {
    const ok = (AVATAR_OPTIONS[part] as readonly Option[]).filter((o) => o.level <= level);
    return ok[Math.floor(rand() * ok.length)]!.id;
  };
  const cfg = Object.fromEntries(AVATAR_PARTS.map((p) => [p, pick(p)])) as AvatarConfig;
  if (cfg.accent === "chapeu" && cfg.hat === "nenhum") cfg.accent = "camisola";
  return cfg;
}

/**
 * Forma curta para o bilhete de jogo e o estado da sala: os ids separados por "|", pela ordem de AVATAR_PARTS.
 * Ex.: "homem|pele2|branca|ganga|nenhum|chinelos_azuis|camisola".
 */
export function encodeLook(cfg: AvatarConfig): string {
  return AVATAR_PARTS.map((p) => cfg[p]).join("|");
}

/** Lê a forma curta. null se não for válida (versão antiga, lixo). */
export function decodeLook(s: string | undefined | null): AvatarConfig | null {
  if (!s) return null;
  const parts = s.split("|");
  if (parts.length !== AVATAR_PARTS.length) return null;
  const r = AvatarConfigSchema.safeParse(Object.fromEntries(AVATAR_PARTS.map((p, i) => [p, parts[i]])));
  return r.success ? r.data : null;
}

/** Aparência pronta a desenhar: cores finais, com a cor da equipa no sítio escolhido. */
export interface ResolvedLook {
  sex: "male" | "female";
  build: { w: number; h: number };
  skin: string;
  shirt: string;
  pants: string;
  shoes: string;
  footwear: FootwearKind;
  hat: { kind: HatKind; color: string } | null;
  hair: string;
}

export function resolveLook(cfg: AvatarConfig, teamColor?: string): ResolvedLook {
  const body = AVATAR_BODIES.find((b) => b.id === cfg.body)!;
  const hat = HATS.find((h) => h.id === cfg.hat)!;
  const foot = FOOTWEAR.find((f) => f.id === cfg.footwear)!;
  const team = (part: string, own: string) => (teamColor && cfg.accent === part ? teamColor : own);
  return {
    sex: body.sex,
    build: body.build,
    skin: SKIN_TONES.find((s) => s.id === cfg.skin)!.color,
    shirt: team("camisola", SHIRTS.find((s) => s.id === cfg.shirt)!.color),
    pants: team("calcas", PANTS.find((s) => s.id === cfg.pants)!.color),
    shoes: team("calcado", foot.color),
    footwear: foot.kind,
    hat: hat.kind ? { kind: hat.kind, color: team("chapeu", hat.color) } : null,
    hair: "#141010",
  };
}
