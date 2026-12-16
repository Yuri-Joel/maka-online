/**
 * Avaliação do jogo: o web pede-a depois de FEEDBACK_AFTER_MATCHES partidas (uma vez; "mais tarde" volta a pedir
 * FEEDBACK_SNOOZE_MATCHES partidas depois). A api envia-a por email (Resend) a quem gere o jogo.
 */
import { z } from "zod";

export const FEEDBACK_AFTER_MATCHES = 2;
export const FEEDBACK_SNOOZE_MATCHES = 3;
export const FEEDBACK_COMMENT_MAX = 1000;
/** o que mais gostou (escolha rápida) */
export const FEEDBACK_LIKES = ["porrada", "armas", "mapas", "grupos", "bonecos", "policia", "outro"] as const;
export const FEEDBACK_LIKE_LABEL: Record<(typeof FEEDBACK_LIKES)[number], string> = {
  porrada: "A porrada",
  armas: "As armas",
  mapas: "Os mapas",
  grupos: "Jogar com o meu grupo",
  bonecos: "Os bonecos",
  policia: "A polícia",
  outro: "Outra coisa",
};

export const FeedbackBodySchema = z.object({
  rating: z.int().min(1).max(5),
  likes: z.array(z.enum(FEEDBACK_LIKES)).max(FEEDBACK_LIKES.length).default([]),
  comment: z.string().trim().max(FEEDBACK_COMMENT_MAX).default(""),
  /** partidas jogadas neste browser */
  matches: z.int().min(0).max(100000),
  /** telemóvel ou computador, instalado como app ou não */
  device: z.string().max(80).default(""),
});
export type FeedbackBody = z.infer<typeof FeedbackBodySchema>;
