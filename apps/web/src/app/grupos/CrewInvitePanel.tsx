"use client";

/**
 * Convidar amigos para um grupo: lista os amigos (online primeiro) com um botão "Convidar".
 * O amigo recebe um aviso com "Entrar" (SocialToasts). Quem ainda não é amigo adiciona-se em /amigos.
 */
import type { FriendEntry } from "@maka/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { crewApi, getFriends } from "@/lib/api";

type Sent = "ok" | "already_member" | "not_friends" | "too_soon" | "error" | "sending";

const SENT_TEXT: Record<Exclude<Sent, "sending">, string> = {
  ok: "Convidado!",
  already_member: "Já é do grupo",
  not_friends: "Já não é teu amigo",
  too_soon: "Espera um bocado",
  error: "Falhou",
};

export function CrewInvitePanel({ crewId, crewName }: { crewId: string; crewName: string }) {
  const [friends, setFriends] = useState<FriendEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [sent, setSent] = useState<Record<string, Sent>>({});

  useEffect(() => {
    let alive = true;
    getFriends()
      .then((r) => {
        if (!alive) return;
        const rank = (f: FriendEntry) => (f.presence.status === "offline" ? 1 : 0);
        setFriends([...r.friends].sort((a, b) => rank(a) - rank(b) || a.nickname.localeCompare(b.nickname)));
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  async function invite(id: string) {
    setSent((s) => ({ ...s, [id]: "sending" }));
    const r = await crewApi.invite(crewId, id).catch(() => "error" as const);
    setSent((s) => ({ ...s, [id]: r }));
  }

  return (
    <div className="mt-2 w-full rounded-xl bg-black/25 p-3">
      <p className="text-xs font-extrabold uppercase tracking-wider text-accent-yellow">Convidar amigos para {crewName}</p>
      {failed && <p className="mt-1 text-sm font-semibold text-red-300">Não foi possível ler os teus amigos.</p>}
      {friends === null && !failed && <p className="mt-1 text-sm font-semibold text-white/60">A carregar…</p>}
      {friends?.length === 0 && (
        <p className="mt-1 text-sm font-semibold text-white/70">
          Ainda não tens amigos no jogo.{" "}
          <Link href="/amigos" className="font-extrabold text-accent-yellow underline">
            Adiciona-os em Amigos
          </Link>{" "}
          e depois convida-os.
        </p>
      )}
      {friends && friends.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1.5">
          {friends.map((f) => {
            const st = sent[f.id];
            return (
              <li key={f.id} className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${f.presence.status === "offline" ? "bg-white/25" : "bg-emerald-400"}`}
                  aria-label={f.presence.status === "offline" ? "offline" : "online"}
                />
                <span className="min-w-0 flex-1 truncate text-sm font-bold">{f.nickname}</span>
                {st && st !== "sending" ? (
                  <span className={`text-xs font-extrabold ${st === "ok" ? "text-emerald-300" : "text-white/60"}`}>{SENT_TEXT[st]}</span>
                ) : (
                  <button
                    type="button"
                    disabled={st === "sending"}
                    onClick={() => void invite(f.id)}
                    className="rounded-full bg-accent-yellow px-3 py-0.5 text-xs font-extrabold uppercase text-[#05163B] disabled:opacity-50"
                  >
                    Convidar
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
