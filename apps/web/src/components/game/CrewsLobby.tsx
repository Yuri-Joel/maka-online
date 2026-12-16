"use client";

/**
 * Grupo contra grupo (modo amigos):
 *  - CrewsLobbyBanner: à espera, mostra os grupos que já estão na sala e quantos faltam para começar;
 *  - CrewRequired: quem não tem grupo activo não entra (o servidor recusa com "crew_required").
 */
import { CREWS_MIN_CREWS, CREWS_MIN_PER_CREW } from "@maka/shared";
import Link from "next/link";

export interface CrewsLobbyEntry {
  crewId: string;
  name: string;
  count: number;
  color: string;
}

export function CrewsLobbyBanner({ crews, countdownS }: { crews: CrewsLobbyEntry[]; countdownS: number }) {
  const ready = crews.filter((c) => c.count >= CREWS_MIN_PER_CREW).length;
  const starting = ready >= CREWS_MIN_CREWS && countdownS > 0;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[8.5rem] z-20 flex justify-center px-3">
      <div className="max-w-md rounded-xl border-2 border-candongueiro-white/70 bg-candongueiro-navy/90 px-4 py-2 text-center backdrop-blur-xs">
        <p className="font-display text-sm tracking-wider text-accent-yellow">
          GRUPO CONTRA GRUPO · {starting ? `COMEÇA EM ${countdownS} s` : "À ESPERA"}
        </p>
        {crews.length > 0 && (
          <ul className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-0.5 text-xs font-extrabold text-candongueiro-white">
            {crews.map((c) => (
              <li key={c.crewId} className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />
                {c.name} {c.count}
                {c.count < CREWS_MIN_PER_CREW && <span className="text-white/60">/{CREWS_MIN_PER_CREW}</span>}
              </li>
            ))}
          </ul>
        )}
        {!starting && (
          <p className="mt-1 text-[11px] font-bold text-candongueiro-white/75">
            Precisa de pelo menos {CREWS_MIN_CREWS} grupos com {CREWS_MIN_PER_CREW} jogadores cada (podem ser desiguais).
            Manda o código da sala aos teus kambas.
          </p>
        )}
      </div>
    </div>
  );
}

export function CrewRequired() {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-2xl border-4 border-accent-yellow bg-surface-card p-6 text-center shadow-2xl">
        <p className="font-display text-2xl tracking-wide text-accent-yellow">PRECISAS DE UM GRUPO</p>
        <p className="mt-2 text-sm font-semibold text-candongueiro-white/85">
          Esta sala é de grupo contra grupo. Cria um grupo ou entra no de um amigo, escolhe-o como activo e volta a
          abrir o convite.
        </p>
        <div className="mt-5 flex gap-2">
          <Link
            href="/"
            className="flex-1 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-extrabold uppercase text-white/80 hover:bg-white/20"
          >
            Início
          </Link>
          <Link
            href="/grupos"
            className="flex-1 rounded-xl border-b-4 border-accent-yellow-dark bg-accent-yellow px-4 py-2.5 font-display text-base text-text-dark"
          >
            GRUPOS
          </Link>
        </div>
      </div>
    </div>
  );
}
