"use client";

/**
 * Ecrãs por cima do jogo: fim da partida (com "Novo jogo"), eliminado, ligação perdida e modo de treino sem servidor.
 */
import type { MatchEndedMessage, Team } from "@maka/shared";
import { useRouter } from "next/navigation";
import { TEAM_META } from "@/lib/playerSession";

export type Overlay =
  | { kind: "ended"; msg: MatchEndedMessage; myTeam: Team }
  | { kind: "disconnected" }
  | null;

const panel =
  "pointer-events-auto w-[min(92vw,420px)] rounded-2xl border-2 border-accent-yellow bg-candongueiro-navy/95 p-6 text-center shadow-2xl";
const primaryBtn =
  "rounded-xl border-b-4 border-amber-700 bg-accent-yellow px-5 py-3 font-display text-lg tracking-wider text-text-dark transition active:translate-y-0.5 active:border-b-0";
const secondaryBtn =
  "rounded-xl border-2 border-white/40 px-5 py-3 font-display text-lg tracking-wider text-candongueiro-white transition hover:bg-white/10";

export function MatchOverlay({ overlay }: { overlay: Overlay }) {
  const router = useRouter();
  if (!overlay) return null;

  if (overlay.kind === "disconnected") {
    return (
      <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/55">
        <div className={panel}>
          <h2 className="font-display text-3xl tracking-wider text-accent-yellow">Ligação perdida</h2>
          <p className="mt-2 text-sm font-bold text-candongueiro-white/80">A ligação ao servidor caiu e não voltou a tempo.</p>
          <div className="mt-5 flex justify-center gap-3">
            <button type="button" className={primaryBtn} onClick={() => window.location.reload()}>
              Voltar a ligar
            </button>
            <button type="button" className={secondaryBtn} onClick={() => router.push("/")}>
              Sair
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { msg, myTeam } = overlay;
  const won = msg.winner === myTeam;
  const draw = msg.winner === "draw";
  const title = draw ? "Empate" : won ? "Ganhaste!" : "Perdeste";
  const winnerText = msg.winner === "draw" ? "Ninguém ganhou desta vez." : `Ganhou: ${TEAM_META[msg.winner].label}`;
  const reasonText = msg.reason === "time_up" ? "Acabou o tempo." : "Uma equipa ficou sem ninguém de pé.";

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/55">
      <div className={panel}>
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-candongueiro-white/60">Fim da partida</p>
        <h2 className={`mt-1 font-display text-5xl tracking-wider ${won ? "text-emerald-300" : draw ? "text-accent-yellow" : "text-accent-red"}`}>
          {title}
        </h2>
        <p className="mt-3 text-base font-extrabold text-candongueiro-white">{winnerText}</p>
        <p className="text-sm font-bold text-candongueiro-white/70">{reasonText}</p>
        <div className="mt-6 flex justify-center gap-3">
          {/* recarrega a página: começa tudo do zero na sala nova, com os mesmos colegas */}
          <button
            type="button"
            className={primaryBtn}
            onClick={() => {
              // de propósito: recarregar limpa o estado do jogo e a ligação antiga
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination
              window.location.href = `/jogo?room=${msg.nextRoomCode}`;
            }}
          >
            Novo jogo
          </button>
          <button type="button" className={secondaryBtn} onClick={() => router.push("/")}>
            Sair
          </button>
        </div>
      </div>
    </div>
  );
}

/** Faixa no topo para o jogador eliminado (continua a ver a partida). */
export function OutBanner() {
  return (
    <div className="pointer-events-none absolute left-1/2 top-20 z-30 -translate-x-1/2 rounded-xl border-2 border-accent-red bg-candongueiro-navy/90 px-4 py-2 text-center">
      <p className="font-display text-xl tracking-wider text-accent-red">Estás fora</p>
      <p className="text-xs font-bold text-candongueiro-white/80">Ficaste sem vidas. Vê a partida até ao fim.</p>
    </div>
  );
}

/** Aviso do modo de treino (sem servidor): sem isto, parece que o jogo está vazio. */
export function DemoBanner() {
  return (
    <div className="pointer-events-auto absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-xl border-2 border-white/30 bg-candongueiro-navy/90 px-4 py-2">
      <span className="text-sm font-bold text-candongueiro-white">Sem ligação ao servidor: estás a jogar sozinho.</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="rounded-lg bg-accent-yellow px-3 py-1 text-sm font-extrabold text-text-dark"
      >
        Tentar outra vez
      </button>
    </div>
  );
}

const LEGEND: Array<[string, string]> = [
  ["W A S D / setas", "andar"],
  ["J", "soco (carrega várias vezes: combo)"],
  ["K", "pontapé"],
  ["L", "agarrar e projectar"],
  ["Espaço", "defender (manter)"],
  ["E", "apanhar arma · comprar ou dar água"],
  ["F3", "ver colisões (depuração)"],
];

/** Controlos no início da partida (desaparece sozinho ao fim de 30 s). No telemóvel, os botões já dizem tudo. */
export function ControlsLegend({ onClose }: { onClose: () => void }) {
  return (
    <div className="pointer-events-auto absolute bottom-4 left-4 z-30 hidden w-72 rounded-xl border-2 border-white/25 bg-candongueiro-navy/90 p-3 md:block">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="font-display text-sm tracking-wider text-accent-yellow">Controlos</span>
        <button type="button" onClick={onClose} className="text-xs font-bold text-candongueiro-white/70 hover:text-white">
          fechar
        </button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
        {LEGEND.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-extrabold text-candongueiro-white">{k}</dt>
            <dd className="text-candongueiro-white/75">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
