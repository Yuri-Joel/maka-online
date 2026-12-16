"use client";

/**
 * Avisos dos amigos em qualquer ecrã (também a jogar): pedidos de amizade, aceitações, convites para uma sala
 * e convites para entrar num grupo.
 * Vêm pela ligação em tempo real (lib/realtime.ts).
 */
import type { Notification, PlayerCard } from "@maka/shared";
import { useEffect, useState } from "react";
import { crewApi, friendActions } from "@/lib/api";
import { subscribeRealtime } from "@/lib/realtime";

type Toast =
  | { id: number; kind: "request"; from: PlayerCard }
  | { id: number; kind: "accepted"; from: PlayerCard }
  | { id: number; kind: "invite"; from: PlayerCard; roomCode: string; mapId?: string }
  | { id: number; kind: "crew"; from: PlayerCard; crewId: string; crewName: string; joined?: "ok" | "error" };

/** quanto tempo fica cada aviso (ms) */
const LIFETIME: Record<Toast["kind"], number> = { request: 15_000, accepted: 6_000, invite: 25_000, crew: 25_000 };

let nextId = 1;

export function SocialToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    return subscribeRealtime((n: Notification) => {
      let t: Toast | null = null;
      if (n.type === "friend_request") t = { id: nextId++, kind: "request", from: n.from };
      else if (n.type === "friend_accepted") t = { id: nextId++, kind: "accepted", from: n.from };
      else if (n.type === "invite") t = { id: nextId++, kind: "invite", from: n.from, roomCode: n.roomCode, mapId: n.mapId };
      else if (n.type === "crew_invite") t = { id: nextId++, kind: "crew", from: n.from, crewId: n.crewId, crewName: n.crewName };
      if (!t) return;
      const toast = t;
      setToasts((all) => [...all.slice(-2), toast]);
      setTimeout(() => setToasts((all) => all.filter((x) => x.id !== toast.id)), LIFETIME[toast.kind]);
    });
  }, []);

  const close = (id: number) => setToasts((all) => all.filter((x) => x.id !== id));
  async function joinCrew(id: number, crewId: string) {
    const r = await crewApi.join(crewId).catch(() => null);
    setToasts((all) => all.map((x) => (x.id === id && x.kind === "crew" ? { ...x, joined: r?.ok ? "ok" : "error" } : x)));
    setTimeout(() => close(id), 2500);
  }
  if (!toasts.length) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-50 flex flex-col items-center gap-2 px-3" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl border-2 border-accent-yellow bg-candongueiro-navy/95 px-4 py-3 text-candongueiro-white shadow-2xl"
        >
          <p className="flex-1 text-sm font-bold leading-snug">
            <span className="text-accent-yellow">{t.from.nickname}</span>
            {t.kind === "request" && " quer ser teu amigo."}
            {t.kind === "accepted" && " aceitou o teu pedido de amizade."}
            {t.kind === "invite" && (
              <>
                {" "}
                convida-te para a sala <span className="font-display tracking-wider">{t.roomCode}</span>.
              </>
            )}
            {t.kind === "crew" &&
              (t.joined === "ok" ? (
                <> · entraste no grupo {t.crewName}!</>
              ) : t.joined === "error" ? (
                <> · não deu para entrar em {t.crewName} (já estás em 5 grupos?)</>
              ) : (
                <>
                  {" "}
                  convida-te para o grupo <span className="text-accent-yellow">{t.crewName}</span>.
                </>
              ))}
          </p>
          {t.kind === "request" && (
            <div className="flex gap-1.5">
              <button
                type="button"
                className="rounded-lg bg-accent-yellow px-2.5 py-1 text-xs font-extrabold uppercase text-text-dark"
                onClick={() => {
                  void friendActions.accept(t.from.id);
                  close(t.id);
                }}
              >
                Aceitar
              </button>
              <button
                type="button"
                className="rounded-lg border border-white/30 px-2.5 py-1 text-xs font-extrabold uppercase"
                onClick={() => {
                  void friendActions.dismiss(t.from.id);
                  close(t.id);
                }}
              >
                Recusar
              </button>
            </div>
          )}
          {t.kind === "invite" && (
            <div className="flex gap-1.5">
              <button
                type="button"
                className="rounded-lg bg-accent-yellow px-2.5 py-1 text-xs font-extrabold uppercase text-text-dark"
                onClick={() => {
                  // página nova: sai da partida actual (se houver) e entra na sala do amigo
                  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarregar limpa o jogo antigo
                  window.location.assign(`/jogo?room=${t.roomCode}${t.mapId ? `&map=${t.mapId}` : ""}`);
                }}
              >
                Entrar
              </button>
              <button
                type="button"
                className="rounded-lg border border-white/30 px-2.5 py-1 text-xs font-extrabold uppercase"
                onClick={() => close(t.id)}
              >
                Agora não
              </button>
            </div>
          )}
          {t.kind === "crew" && !t.joined && (
            <div className="flex gap-1.5">
              <button
                type="button"
                className="rounded-lg bg-accent-yellow px-2.5 py-1 text-xs font-extrabold uppercase text-text-dark"
                onClick={() => void joinCrew(t.id, t.crewId)}
              >
                Entrar
              </button>
              <button
                type="button"
                className="rounded-lg border border-white/30 px-2.5 py-1 text-xs font-extrabold uppercase"
                onClick={() => close(t.id)}
              >
                Agora não
              </button>
            </div>
          )}
          {t.kind === "accepted" && (
            <button type="button" aria-label="Fechar" className="px-1 text-lg font-bold text-white/60" onClick={() => close(t.id)}>
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
