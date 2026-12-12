"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FriendsPanel } from "@/components/social/FriendsPanel";
import { ensureGuest, getMe } from "@/lib/api";
import { getStoredSession } from "@/lib/playerSession";
import { nicknameProblem } from "@maka/shared";

export default function FriendsPage() {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  // os amigos precisam de uma sessão: a que existe, ou um convidado novo com o nome guardado
  useEffect(() => {
    let alive = true;
    const nick = getStoredSession().nickname;
    (async () => (await getMe()) ?? (await ensureGuest(nicknameProblem(nick) ? "" : nick)))()
      .then(() => alive && setState("ready"))
      .catch(() => alive && setState("error"));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <main className="flex min-h-screen flex-col bg-candongueiro-navy text-candongueiro-white">
      <div className="candongueiro-stripe h-3 w-full shrink-0" />
      <div className="mx-auto w-full max-w-xl flex-1 px-4 py-6">
        <Link href="/" className="text-sm font-extrabold uppercase tracking-wider text-text-muted hover:text-candongueiro-white">
          ← Início
        </Link>
        <h1 className="mt-3 font-display text-4xl tracking-wide text-accent-yellow">AMIGOS</h1>
        <div className="mt-5">
          {state === "ready" && <FriendsPanel />}
          {state === "loading" && <p className="font-semibold text-text-muted">A carregar...</p>}
          {state === "error" && (
            <p className="font-semibold text-accent-red">Não foi possível falar com o servidor. Tenta outra vez daqui a pouco.</p>
          )}
        </div>
      </div>
    </main>
  );
}
