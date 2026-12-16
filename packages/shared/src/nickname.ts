/**
 * Regras do nome de jogador: 3 a 16 caracteres, letras (com acentos), números, espaço, _ . -;
 * único (sem distinguir maiúsculas nem acentos) e sem palavrões.
 * O filtro é simples de propósito: apanha os palavrões comuns em português (Angola, Portugal, Brasil) e em inglês,
 * também escritos com números (p.ex. "f0d4") ou letras repetidas, sem bloquear nomes normais.
 */
import { z } from "zod";

export const NICKNAME_MIN = 3;
export const NICKNAME_MAX = 16;
const NICKNAME_RE = /^[\p{L}\p{N} _.-]+$/u;

export type NicknameProblem = "short" | "long" | "chars" | "profanity" | "reserved";

/** Chave para a unicidade: minúsculas, sem acentos, espaços colapsados. "Yúri " e "yuri" dão o mesmo. */
export function nicknameKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", $: "s", "!": "i" };

/** Só letras, sem acentos, números trocados por letras e letras repetidas colapsadas ("fooodaa" → "foda"). */
function squash(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[0-9@$!]/g, (c) => LEET[c] ?? "")
    .replace(/[^a-z]/g, "")
    .replace(/(.)\1+/g, "$1");
}

/** Palavrões que nunca aparecem dentro de nomes normais: procurados em qualquer parte do nome. */
const ANYWHERE = [
  "caralh", "fodase", "foder", "fodid", "merda", "buceta", "xoxota", "paneleir", "cabrao", "filhodaputa", "putaqueopariu",
  "fuck", "shit", "bitch", "cunt", "nigg", "niga", "whore", "slut", "faggot", "rapist", "hitler", "nazi", "porn", "penis", "vagina",
  "kuribot", // não é palavrão grave, mas também não é nome
];

/** Palavras curtas que podem aparecer dentro de nomes normais (Pilar, Computador, Cunha): só contam sozinhas. */
const WHOLE_WORD = ["puta", "puto", "cona", "pila", "piça", "pica", "cu", "foda", "porra", "corno", "viado", "bicha", "rola", "cus", "ass", "dick", "cock", "fag", "sex"];

/** Nomes que confundem (parecem do jogo ou de quem o gere). */
const RESERVED = ["admin", "administrador", "moderador", "mod", "maka", "makaonline", "sistema", "servidor", "suporte", "staff", "bot", "policia"];

/** Palavras do nome: separa por espaços, símbolos, números e maiúsculas a meio ("PutaMadre" → puta, madre). */
function words(name: string): string[] {
  return name
    .replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1 $2")
    .split(/[^\p{L}0-9@$!]+/u)
    .map(squash)
    .filter(Boolean);
}

/** O problema do nome, ou null se pode ser usado (a unicidade é vista na base de dados). */
export function nicknameProblem(raw: string): NicknameProblem | null {
  const name = raw.trim();
  if ([...name].length < NICKNAME_MIN) return "short";
  if ([...name].length > NICKNAME_MAX) return "long";
  if (!NICKNAME_RE.test(name)) return "chars";
  return badWordsProblem(name);
}

/** Só o filtro (palavrões e nomes reservados), sem as regras do tamanho: também serve aos nomes dos grupos. */
export function badWordsProblem(raw: string): "profanity" | "reserved" | null {
  const name = raw.trim();
  const all = squash(name);
  if (RESERVED.includes(all)) return "reserved";
  if (ANYWHERE.some((w) => all.includes(w))) return "profanity";
  const ws = words(name);
  if (ws.some((w) => WHOLE_WORD.includes(w))) return "profanity";
  return null;
}

/** Mensagem para o jogador. */
export const NICKNAME_PROBLEM_TEXT: Record<NicknameProblem | "taken", string> = {
  short: `O nome tem de ter pelo menos ${NICKNAME_MIN} caracteres.`,
  long: `O nome pode ter no máximo ${NICKNAME_MAX} caracteres.`,
  chars: "Usa só letras, números, espaço, _ . e -.",
  profanity: "Esse nome não pode ser usado. Escolhe outro.",
  reserved: "Esse nome está reservado. Escolhe outro.",
  taken: "Esse nome já está a ser usado por outro jogador.",
};

/** Nome válido (sem a unicidade). */
export const NicknameSchema = z
  .string()
  .trim()
  .superRefine((s, ctx) => {
    const p = nicknameProblem(s);
    if (p) ctx.addIssue({ code: "custom", message: p });
  });

/** GET /nicknames/check?name=… */
export const NicknameCheckResponseSchema = z.object({
  ok: z.boolean(),
  reason: z.enum(["short", "long", "chars", "profanity", "reserved", "taken"]).optional(),
});
export type NicknameCheckResponse = z.infer<typeof NicknameCheckResponseSchema>;
