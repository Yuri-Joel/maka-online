"use client";

/**
 * Faixa ao centro, por baixo do HUD: a contagem antes de começar (equipas, esquadrões) e, a jogar, os KOs
 * (por equipa, ou os melhores em todos contra todos).
 */
import { MODE_LABEL, TEAM_MIN_PLAYERS, levelBonus, streakBonus, type GameMode, type Team } from "@maka/shared";
import { TEAM_META } from "@/lib/playerSession";

export interface MatchStatusProps {
  mode: GameMode;
  phase: "waiting" | "playing" | "ended";
  countdownS: number;
  teamSize: number;
  counts: Record<Team, number>;
  score: {
    mine: number;
    streak: number;
    level: number;
    red: number;
    blue: number;
    top: Array<{ name: string; kos: number; color: string }>;
  };
}

const chip = "rounded-xl border-2 border-candongueiro-white/70 bg-candongueiro-navy/85 px-3 py-1 backdrop-blur-xs";

export function MatchStatus({ mode, phase, countdownS, teamSize, counts, score }: MatchStatusProps) {
  if (phase === "ended") return null;

  if (phase === "waiting") {
    return (
      <div className="pointer-events-none fixed inset-x-0 top-[8.5rem] z-20 flex justify-center px-3">
        <div className={`${chip} text-center`}>
          <p className="font-display text-sm tracking-wider text-accent-yellow">
            {MODE_LABEL[mode].toUpperCase()} · {countdownS} s
          </p>
          {mode === "team" ? (
            <p className="text-xs font-bold text-candongueiro-white">
              <span style={{ color: TEAM_META.red.primaryColor }}>Vermelho {counts.red}/{teamSize}</span>
              {" · "}
              <span style={{ color: "#60a5fa" }}>Azul {counts.blue}/{teamSize}</span>
              <span className="block text-[11px] text-candongueiro-white/70">
                Com menos de {TEAM_MIN_PLAYERS} por equipa, passa a todos contra todos.
              </span>
            </p>
          ) : (
            <p className="text-xs font-bold text-candongueiro-white/80">
              {mode === "squads"
                ? "À espera de mais jogadores (até 4). Se ninguém vier, entra um líder bot."
                : "À espera do adversário. Se não aparecer, entra um líder bot."}
            </p>
          )}
        </div>
      </div>
    );
  }

  const streak = streakBonus(score.streak);
  const bonus = Math.round((streak + levelBonus(score.level)) * 100);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[8.5rem] z-10 flex flex-col items-center gap-1 px-3">
      <div className={`${chip} flex items-center gap-3 text-xs font-extrabold text-candongueiro-white`}>
        {mode !== "team" ? (
          <>
            <span className="text-accent-yellow">Os teus KOs: {score.mine}</span>
            {score.top.slice(0, 3).map((t, i) => (
              <span key={`${t.name}-${i}`} className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: t.color }} />
                {i + 1}º {t.name} {t.kos}
              </span>
            ))}
            {mode === "squads" && <span className="hidden text-candongueiro-white/60 md:inline">· 1 Segue-me 2 Ataca 3 Defende</span>}
          </>
        ) : (
          <>
            <span style={{ color: TEAM_META.red.primaryColor }}>Vermelho {score.red}</span>
            <span className="text-candongueiro-white/60">KOs</span>
            <span style={{ color: "#60a5fa" }}>{score.blue} Azul</span>
            <span className="text-accent-yellow">· teus {score.mine}</span>
          </>
        )}
      </div>
      {/* sequência de KOs: mostra o bónus de dano (sequência + nível) */}
      {streak > 0 && (
        <div
          className={`rounded-lg border-2 px-2.5 py-0.5 font-display text-xs tracking-wider ${
            streak >= 0.2 ? "border-red-400 bg-red-600/85 text-white" : "border-amber-300 bg-amber-500/85 text-text-dark"
          }`}
        >
          SEQUÊNCIA {score.streak} · +{bonus}% DANO
        </div>
      )}
    </div>
  );
}
