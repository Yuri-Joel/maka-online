/**
 * POST /feedback: a avaliação do jogo (estrelas, o que gostou e um comentário), enviada por email a quem gere o jogo.
 * O envio é pelo Resend (RESEND_API_KEY + FEEDBACK_EMAIL_TO no .env); sem chave, fica só no registo da api.
 * Um envio por jogador a cada FEEDBACK_COOLDOWN_MS.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { FEEDBACK_LIKE_LABEL, FeedbackBodySchema, levelFromXp, type FeedbackBody, type TokenClaims } from "@maka/shared";
import { z } from "zod";
import type { PlayerRepo } from "./players";

const FEEDBACK_COOLDOWN_MS = 60_000;

export interface Mailer {
  send(mail: { subject: string; text: string; html: string }): Promise<void>;
}

/** Envia pelo Resend (https://resend.com/docs/api-reference/emails/send-email). */
export function resendMailer(opts: { apiKey: string; to: string; from: string }): Mailer {
  return {
    async send(mail) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: opts.from, to: [opts.to], subject: mail.subject, text: mail.text, html: mail.html }),
      });
      if (!res.ok) throw new Error(`Resend respondeu ${res.status}: ${await res.text()}`);
    },
  };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function feedbackMail(fb: FeedbackBody, who: { nickname: string; level: number; id: string }) {
  const stars = "★".repeat(fb.rating) + "☆".repeat(5 - fb.rating);
  const likes = fb.likes.map((l) => FEEDBACK_LIKE_LABEL[l]).join(", ") || "(nada escolhido)";
  const subject = `Maka Online: ${fb.rating}/5 de ${who.nickname}`;
  const lines = [
    `Avaliação: ${stars} (${fb.rating}/5)`,
    `Jogador: ${who.nickname} (nível ${who.level}, id ${who.id})`,
    `Partidas jogadas: ${fb.matches}`,
    `Aparelho: ${fb.device || "?"}`,
    `Gostou de: ${likes}`,
    "",
    fb.comment || "(sem comentário)",
  ];
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px">
<p style="font-size:22px;color:#e0a800;margin:0">${stars}</p>
<p><b>${esc(who.nickname)}</b> · nível ${who.level} · ${fb.matches} partidas · ${esc(fb.device || "?")}</p>
<p><b>Gostou de:</b> ${esc(likes)}</p>
<blockquote style="border-left:3px solid #0057b8;margin:0;padding:4px 12px;white-space:pre-wrap">${esc(fb.comment || "(sem comentário)")}</blockquote>
</div>`;
  return { subject, text: lines.join("\n"), html };
}

export async function registerFeedback(
  app: FastifyInstance,
  deps: { players: PlayerRepo; mailer?: Mailer; readClaims: (req: FastifyRequest) => Promise<TokenClaims | null>; now?: () => Date },
) {
  const last = new Map<string, number>();
  const now = () => (deps.now?.() ?? new Date()).getTime();

  app.post("/feedback", async (req, reply) => {
    const claims = await deps.readClaims(req);
    const player = claims ? await deps.players.findById(claims.sub) : null;
    if (!player) return reply.code(401).send({ error: "unauthorized" });
    const body = FeedbackBodySchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body", issues: z.flattenError(body.error) });
    const t = now();
    if (t - (last.get(player.id) ?? -Infinity) < FEEDBACK_COOLDOWN_MS) return reply.code(429).send({ error: "too_soon" });
    last.set(player.id, t);

    const mail = feedbackMail(body.data, { nickname: player.nickname, level: levelFromXp(player.xp), id: player.id });
    if (!deps.mailer) {
      req.log.info({ feedback: body.data, player: player.id }, "avaliação recebida (sem RESEND_API_KEY: não foi enviada por email)");
      return reply.code(202).send({ ok: true, emailed: false });
    }
    try {
      await deps.mailer.send(mail);
    } catch (e) {
      req.log.error(e, "falhou o envio da avaliação por email");
      return reply.code(502).send({ error: "mail_failed" });
    }
    return reply.code(202).send({ ok: true, emailed: true });
  });
}
