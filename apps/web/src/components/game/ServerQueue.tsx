"use client";

/**
 * Servidor cheio: o jogador está na fila (packages/shared/src/queue.ts). O GameClient volta a tentar sozinho a cada
 * poucos segundos; isto só mostra o lugar e deixa sair.
 */
import Link from "next/link";
import type { QueueStatus } from "@maka/shared";

export function ServerQueue({ status }: { status: QueueStatus }) {
  const next = status.position === 1;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
      <div
        role="status"
        aria-live="polite"
        className="w-full max-w-sm rounded-2xl border-4 border-accent-yellow bg-surface-card p-6 text-center shadow-2xl"
      >
        <p className="font-display text-2xl tracking-wide text-accent-yellow">SERVIDOR CHEIO</p>
        <p className="mt-2 text-sm font-semibold text-candongueiro-white/85">
          Há muita gente a jogar agora. Ficaste na fila e entras sozinho quando chegar a tua vez: não feches esta página.
        </p>
        <p className="mt-5 font-display text-5xl text-candongueiro-white">{status.position}º</p>
        <p className="mt-1 text-xs font-bold uppercase tracking-wide text-candongueiro-white/60">
          {next ? "És o próximo!" : `na fila de ${status.total}`}
        </p>
        <Link
          href="/"
          className="mt-6 inline-block w-full rounded-xl bg-white/10 px-4 py-2.5 text-sm font-extrabold uppercase text-white/80 hover:bg-white/20"
        >
          Sair da fila
        </Link>
      </div>
    </div>
  );
}
