"use client";

/**
 * Ecrãs por cima do jogo: fim da partida (com "Novo jogo"), eliminado, ligação perdida e modo de treino sem servidor.
 */
import { crewColor, isFreeForAll, type MatchEndedMessage, type Team } from "@maka/shared";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { friendActions } from "@/lib/api";
import { TEAM_META } from "@/lib/playerSession";

export type Overlay =
  | { kind: "ended"; msg: MatchEndedMessage; myTeam: Team; myId: string; myUid: string }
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

  const { msg, myTeam, myId, myUid } = overlay;
  const draw = msg.winner === "draw";
  const myCrewId = msg.scores.find((s) => s.id === myId)?.crewId;
  const won =
    msg.winner === "player"
      ? msg.winnerId === myId
      : msg.winner === "crew"
        ? !!myCrewId && myCrewId === msg.winnerCrewId
        : msg.winner === myTeam;
  const title = draw ? "Empate" : won ? "Ganhaste!" : "Perdeste";
  const winnerName = msg.scores.find((s) => s.id === msg.winnerId)?.name;
  const winnerText =
    msg.winner === "draw"
      ? "Ninguém ganhou desta vez."
      : msg.winner === "player"
        ? `Ganhou: ${winnerName ?? "?"}`
        : msg.winner === "crew"
          ? msg.mode === "squads"
            ? `Ganhou o esquadrão de ${msg.winnerCrew ?? "?"}`
            : `Ganhou o grupo: ${msg.winnerCrew ?? "?"}`
          : `Ganhou: ${TEAM_META[msg.winner].label}`;
  const reasonText =
    msg.reason === "time_up"
      ? "Acabou o tempo: ganha quem fez mais KOs."
      : msg.reason === "last_standing"
        ? "Só ficou um lado de pé."
        : msg.reason === "all_arrested"
          ? "A polícia prendeu toda a gente."
        : "Uma equipa ficou sem ninguém de pé.";

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/55">
      <div className={panel}>
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-candongueiro-white/60">Fim da partida</p>
        <h2 className={`mt-1 font-display text-5xl tracking-wider ${won ? "text-emerald-300" : draw ? "text-accent-yellow" : "text-accent-red"}`}>
          {title}
        </h2>
        <p className="mt-3 text-base font-extrabold text-candongueiro-white">{winnerText}</p>
        <p className="text-sm font-bold text-candongueiro-white/70">{reasonText}</p>
        <Scoreboard msg={msg} myId={myId} myUid={myUid} />
        <div className="mt-6 flex justify-center gap-3">
          {/* recarrega a página: começa tudo do zero na sala nova, com os mesmos colegas */}
          <button
            type="button"
            className={primaryBtn}
            onClick={() => {
              // de propósito: recarregar limpa o estado do jogo e a ligação antiga
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination
              // o mesmo modo (esquadrões continua esquadrões); quem chegar primeiro cria a sala
              window.location.href = `/jogo?room=${msg.nextRoomCode}&mode=${msg.mode}`;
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

/** KOs de cada um (do melhor para o pior), com "Adicionar amigo" nos outros jogadores. */
function Scoreboard({ msg, myId, myUid }: { msg: MatchEndedMessage; myId: string; myUid: string }) {
  const [state, setState] = useState<Record<string, "sent" | "no">>({});
  async function add(uid: string) {
    const r = await friendActions.request(uid).catch(() => "error" as const);
    setState((s) => ({ ...s, [uid]: r === "ok" ? "sent" : "no" }));
  }
  return (
    <div className="mt-4 max-h-52 overflow-y-auto rounded-xl border border-white/15 bg-white/5 p-2 text-left">
      <div className="flex px-1.5 pb-1 text-[11px] font-extrabold uppercase tracking-wider text-candongueiro-white/60">
        <span className="flex-1">Jogador</span>
        <span className="w-9 text-center">KOs</span>
        <span className="w-9 text-center">Caiu</span>
        <span className="w-11 text-center">XP</span>
        <span className="w-28" />
      </div>
      <ul className="space-y-0.5">
        {msg.scores.map((p, i) => {
          const canAdd = !p.bot && p.uid && p.uid !== myUid;
          return (
            <li key={p.id} className={`flex items-center gap-2 rounded-lg px-1.5 py-1 ${p.id === myId ? "bg-accent-yellow/15" : ""}`}>
              {/* em todos contra todos não há equipas: só o lugar */}
              {isFreeForAll(msg.mode) ? (
                <span className="w-4 shrink-0 text-center text-xs font-extrabold text-candongueiro-white/60">{i + 1}</span>
              ) : (
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: TEAM_META[p.team].primaryColor }} />
              )}
              <span className="min-w-0 flex-1 truncate text-sm font-bold text-candongueiro-white">
                {p.name}
                {p.bot && <span className="ml-1 text-[10px] font-extrabold text-candongueiro-white/50">BOT</span>}
                {p.crew && (
                  <span className="ml-1.5 text-[10px] font-extrabold uppercase" style={{ color: crewColor(p.crewId ?? "") }}>
                    {p.crew}
                  </span>
                )}
              </span>
              <span className="w-9 text-center font-display text-sm text-accent-yellow">{p.kos}</span>
              <span className="w-9 text-center text-sm font-bold text-candongueiro-white/70">{p.downs}</span>
              <span className="w-11 text-center text-sm font-extrabold text-emerald-300">{p.bot ? "" : `+${p.xp}`}</span>
              <span className="flex w-28 justify-end">
                {canAdd &&
                  (state[p.uid] === "sent" ? (
                    <span className="text-[11px] font-bold text-emerald-300">Pedido enviado</span>
                  ) : state[p.uid] === "no" ? (
                    <span className="text-[11px] font-bold text-candongueiro-white/50">Não foi possível</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => add(p.uid)}
                      className="rounded-lg bg-accent-yellow px-2 py-0.5 text-[11px] font-extrabold uppercase text-text-dark"
                    >
                      Adicionar amigo
                    </button>
                  ))}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Faixa no topo para o jogador eliminado (continua a ver a partida). */
export function OutBanner({
  arrested = false,
  watching,
  backAt,
}: {
  arrested?: boolean;
  watching?: string;
  /** vidas infinitas: quando volta ao jogo (Date.now()) */
  backAt?: number | null;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!backAt) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [backAt]);
  const backInS = backAt ? Math.ceil((backAt - now) / 1000) : undefined;
  if (arrested && backInS !== undefined) {
    return (
      <div className="pointer-events-none absolute left-1/2 top-48 z-30 -translate-x-1/2 rounded-xl border-2 border-accent-red bg-candongueiro-navy/90 px-4 py-2 text-center">
        <p className="font-display text-xl tracking-wider text-accent-red">Foste preso</p>
        <p className="text-xs font-bold text-candongueiro-white/80">
          Voltas ao jogo daqui a <span className="font-display text-accent-yellow">{Math.max(0, backInS)} s</span>.
          {watching ? ` Estás a ver ${watching}.` : ""}
        </p>
      </div>
    );
  }
  return (
    <div className="pointer-events-none absolute left-1/2 top-48 z-30 -translate-x-1/2 rounded-xl border-2 border-accent-red bg-candongueiro-navy/90 px-4 py-2 text-center">
      <p className="font-display text-xl tracking-wider text-accent-red">{arrested ? "Foste preso" : "Estás fora"}</p>
      <p className="text-xs font-bold text-candongueiro-white/80">
        {arrested ? "A polícia levou-te." : "Ficaste sem vidas."} Vê a partida até ao fim
        {watching ? `: estás a ver ${watching}.` : "."}
      </p>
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
  ["J", "soco ou golpe com a arma (combo)"],
  ["L", "morote de jiu-jitsu (agarrar e projectar)"],
  ["Q", "atirar (manter para ir mais longe)"],
  ["Espaço", "defender · levantar o escudo (bidão, tábua)"],
  ["E", "apanhar objecto · comprar ou dar água"],
  ["R · G", "trocar o objecto da mão · largá-lo"],
  ["Clique esq. · dir.", "soco/disparo · defender"],
  ["T", "chat"],
  ["V", "mudar visão (Atual / 2ª Pessoa / 1ª Pessoa)"],
  ["M", "mostrar ou esconder mapa"],
  ["F3", "ver colisões (depuração)"],
  ["F2", "ver desempenho: FPS (depuração)"],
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
      {/* separador novo: não sai da partida */}
      <a href="/ajuda" target="_blank" rel="noopener" className="mt-2 block text-xs font-extrabold text-accent-yellow underline">
        Ajuda completa (regras, armas, polícia…)
      </a>
    </div>
  );
}
