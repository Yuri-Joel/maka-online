"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  FEEDBACK_AFTER_MATCHES,
  FEEDBACK_COMMENT_MAX,
  FEEDBACK_LIKES,
  FEEDBACK_LIKE_LABEL,
  FEEDBACK_SNOOZE_MATCHES,
} from "@maka/shared";
import { useState } from "react";
import { sendFeedback } from "@/lib/api";

type Like = (typeof FEEDBACK_LIKES)[number];

const MATCHES_KEY = "maka:matchesPlayed";
/** partida a partir da qual se volta a pedir (−1 = já avaliou, não pedir mais) */
const ASK_AT_KEY = "maka:feedbackAskAt";

const num = (k: string, d: number) => {
  const v = Number(window.localStorage.getItem(k));
  return Number.isFinite(v) && window.localStorage.getItem(k) !== null ? v : d;
};

/** Conta mais uma partida acabada neste browser. Devolve true se é altura de pedir a avaliação. */
export function countMatchAndShouldAsk(): boolean {
  try {
    const played = num(MATCHES_KEY, 0) + 1;
    window.localStorage.setItem(MATCHES_KEY, String(played));
    const askAt = num(ASK_AT_KEY, FEEDBACK_AFTER_MATCHES);
    return askAt >= 0 && played >= askAt;
  } catch {
    return false;
  }
}

function matchesPlayed(): number {
  try {
    return num(MATCHES_KEY, 0);
  } catch {
    return 0;
  }
}

function device(): string {
  const touch = window.matchMedia?.("(pointer: coarse)").matches;
  const app = window.matchMedia?.("(display-mode: standalone)").matches || window.matchMedia?.("(display-mode: fullscreen)").matches;
  return `${touch ? "telemóvel" : "computador"}${app ? " (app instalada)" : ""}`;
}

const STAR_TEXT = ["", "Fraquinho", "Dá para o gasto", "Está fixe", "Bué fixe!", "Brutal, kota!"];

export function FeedbackModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [rating, setRating] = useState(0);
  const [likes, setLikes] = useState<Like[]>([]);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");

  function later() {
    try {
      window.localStorage.setItem(ASK_AT_KEY, String(matchesPlayed() + FEEDBACK_SNOOZE_MATCHES));
    } catch {
      // sem localStorage: volta a pedir na próxima
    }
    onClose();
  }

  async function submit() {
    if (!rating) return;
    setState("sending");
    const r = await sendFeedback({ rating, likes, comment: comment.trim(), matches: matchesPlayed(), device: device() }).catch(
      () => "error" as const,
    );
    if (r === "error") return setState("error");
    try {
      window.localStorage.setItem(ASK_AT_KEY, "-1");
    } catch {
      // nada
    }
    setState("done");
    setTimeout(onClose, 1800);
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && later()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[61] max-h-[94vh] w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border-4 border-candongueiro-white bg-surface-card p-5 shadow-2xl focus:outline-none">
          {state === "done" ? (
            <div className="py-6 text-center">
              <p className="font-display text-3xl text-accent-yellow">OBRIGADO, KAMBA!</p>
              <p className="mt-2 font-semibold text-text-muted">A tua avaliação chegou aos devs.</p>
            </div>
          ) : (
            <>
              <Dialog.Title className="font-display text-2xl tracking-wide text-candongueiro-white">
                O QUE ACHAS DO MAKA?
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm font-semibold text-text-muted">
                Já jogaste {matchesPlayed()} partidas. Diz-nos a verdade, não ficamos chateados (muito) kkk
              </Dialog.Description>

              <div className="mt-4 flex justify-center gap-1.5" role="radiogroup" aria-label="Estrelas">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={rating === n}
                    aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
                    onClick={() => setRating(n)}
                    className={`text-4xl leading-none transition active:scale-90 ${n <= rating ? "text-accent-yellow" : "text-white/25"}`}
                  >
                    ★
                  </button>
                ))}
              </div>
              <p className="mt-1 h-5 text-center text-sm font-extrabold text-accent-yellow">{STAR_TEXT[rating]}</p>

              <p className="mt-3 text-xs font-extrabold uppercase tracking-wider text-candongueiro-white/80">O que curtiste mais?</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {FEEDBACK_LIKES.map((l) => {
                  const on = likes.includes(l);
                  return (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setLikes((cur) => (on ? cur.filter((x) => x !== l) : [...cur, l]))}
                      className={`rounded-full px-3 py-1 text-xs font-extrabold transition ${
                        on ? "bg-accent-yellow text-text-dark" : "bg-white/10 text-white/80 hover:bg-white/20"
                      }`}
                    >
                      {FEEDBACK_LIKE_LABEL[l]}
                    </button>
                  );
                })}
              </div>

              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                maxLength={FEEDBACK_COMMENT_MAX}
                rows={3}
                placeholder="O que melhorar? Bugs, ideias, reclamações…"
                className="mt-3 w-full resize-none rounded-xl border-2 border-white/15 bg-candongueiro-navy px-3 py-2 text-sm font-semibold text-white placeholder:text-white/40 focus:border-accent-yellow focus:outline-none"
              />
              {state === "error" && (
                <p className="mt-1 text-sm font-bold text-accent-red">Não foi possível enviar. Tenta outra vez.</p>
              )}

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={later}
                  className="flex-1 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-extrabold uppercase text-white/80 hover:bg-white/20"
                >
                  Mais tarde
                </button>
                <button
                  type="button"
                  disabled={!rating || state === "sending"}
                  onClick={() => void submit()}
                  className="flex-1 rounded-xl border-b-4 border-accent-yellow-dark bg-accent-yellow px-4 py-2.5 font-display text-base text-text-dark disabled:opacity-50"
                >
                  {state === "sending" ? "A ENVIAR…" : "ENVIAR"}
                </button>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
