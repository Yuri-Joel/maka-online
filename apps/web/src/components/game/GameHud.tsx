"use client";

import {
  HEAT_MAX,
  HP_PER_LIFE,
  MAX_LIVES,
  MAX_PLAYERS,
  ITEMS,
  type Team,
  type WeaponKind,
} from "@maka/shared";
import { useRouter } from "next/navigation";
import { UsersIcon } from "@/components/icons/MakaIcons";
import { ItemIcon } from "@/components/icons/ItemIcon";
import { TEAM_META } from "@/lib/playerSession";

export type ConnectionStatus = "connecting" | "online" | "demo";

interface GameHudProps {
  playerName: string;
  team: Team;
  roomCode: string;
  /** abre o painel para convidar amigos para esta sala */
  onInvite?: () => void;
  timeLeftMs: number;
  playerCount: number;
  /** vida da vida actual (0..HP_PER_LIFE) e vidas que restam (0..MAX_LIVES) */
  hp?: number;
  lives?: number;
  heat?: number;
  policeActive?: boolean;
  /** agentes de pé na rua */
  policeCount?: number;
  /** objecto na mão (arma ou escudo) e no bolso, com as utilizações que restam */
  weapon?: WeaponKind | null;
  weaponUses?: number;
  pocket?: WeaponKind | null;
  pocketUses?: number;
  /** pedras empilhadas em cada lugar */
  weaponCount?: number;
  pocketCount?: number;
  /** a trocar de lugar (R) */
  swapping?: boolean;
  inMud?: boolean;
  pingMs: number;
  status: ConnectionStatus;
}

function formatTimer(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function GameHud({
  playerName,
  team,
  roomCode,
  onInvite,
  timeLeftMs,
  playerCount,
  hp = HP_PER_LIFE,
  lives = MAX_LIVES,
  heat = 0,
  policeActive = false,
  policeCount = 5,
  weapon = null,
  weaponUses = 0,
  pocket = null,
  pocketUses = 0,
  weaponCount = 1,
  pocketCount = 1,
  swapping = false,
  inMud = false,
  pingMs,
  status,
}: GameHudProps) {
  const router = useRouter();
  const teamInfo = TEAM_META[team];

  const pingColor =
    pingMs < 90
      ? "text-emerald-400"
      : pingMs < 180
        ? "text-accent-yellow"
        : "text-accent-red";

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 sm:p-4">
      {/* Esquerda: Jogador & Sala */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 rounded-xl border-2 border-candongueiro-white/80 bg-candongueiro-navy/85 px-3 py-1.5 backdrop-blur-xs">
          <span
            className="h-3.5 w-3.5 rounded-full border border-white"
            style={{ backgroundColor: teamInfo.primaryColor }}
          />
          <span className="text-base font-extrabold tracking-wide text-candongueiro-white">
            {playerName}
          </span>
          <span className="rounded-md bg-candongueiro-blue px-2 py-0.5 font-display text-xs tracking-wider text-accent-yellow">
            {roomCode}
          </span>
          {onInvite && (
            <button
              type="button"
              onClick={onInvite}
              className="pointer-events-auto rounded-md border border-accent-yellow/70 px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide text-accent-yellow hover:bg-accent-yellow/15"
            >
              + Convidar
            </button>
          )}
        </div>

        {/* Vida: uma barra só, com um bloco por vida; o bloco da vida actual esvazia com o dano */}
        <div
          className="flex items-center gap-1 rounded-xl border-2 border-candongueiro-white/80 bg-candongueiro-navy/85 px-2.5 py-2 backdrop-blur-xs"
          aria-label={`${lives} vidas, ${hp} de vida`}
        >
          {Array.from({ length: MAX_LIVES }, (_, i) => {
            const fill = i < lives - 1 ? 100 : i === lives - 1 ? Math.max(0, Math.min(100, (hp / HP_PER_LIFE) * 100)) : 0;
            const low = i === lives - 1 && fill <= 30;
            return (
              <span key={i} className="h-3 w-10 overflow-hidden rounded-sm bg-white/15">
                <span
                  className={`block h-full transition-[width] duration-150 ${low ? "bg-accent-red" : "bg-emerald-400"}`}
                  style={{ width: `${fill}%` }}
                />
              </span>
            );
          })}
        </div>

        <span
          className={`rounded-lg border px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider ${
            status === "online"
              ? "border-emerald-400/50 bg-emerald-950/80 text-emerald-300"
              : status === "connecting"
                ? "border-accent-yellow/50 bg-amber-950/80 text-accent-yellow"
                : "border-white/25 bg-slate-900/85 text-text-muted"
          }`}
        >
          {status === "online"
            ? "ONLINE"
            : status === "connecting"
              ? "A LIGAR..."
              : "DEMO LOCAL"}
        </span>
      </div>

      {/* Centro: Tempo da Sala + Barra de Maka / Polícia */}
      <div className="flex flex-col items-center gap-1.5">
        <div className="rounded-xl border-2 border-accent-yellow bg-candongueiro-navy/90 px-4 py-1 text-center shadow-lg backdrop-blur-xs">
          <span className="font-display text-xl tracking-widest text-accent-yellow sm:text-2xl">
            {formatTimer(timeLeftMs)}
          </span>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-white/20 bg-candongueiro-navy/85 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider">
          <span className={policeActive ? "animate-pulse text-accent-red" : "text-accent-yellow"}>
            {policeActive ? `POLÍCIA NA RUA (${policeCount})!` : "Maka"}
          </span>
          <span className="h-2 w-20 overflow-hidden rounded-full bg-white/15">
            <span
              className={`block h-full rounded-full transition-[width] duration-150 ${
                policeActive ? "bg-accent-red" : heat > 70 ? "bg-orange-400" : "bg-accent-yellow"
              }`}
              style={{ width: `${Math.max(0, Math.min(100, (heat / HEAT_MAX) * 100))}%` }}
            />
          </span>
        </div>
        {/* inventário: 2 lugares; o activo (na mão) destacado */}
        <div className={`flex items-center gap-1.5 transition-opacity ${swapping ? "opacity-60" : ""}`}>
          <ItemSlot kind={weapon} uses={weaponUses} count={weaponCount} active />
          <ItemSlot kind={pocket} uses={pocketUses} count={pocketCount} active={false} />
          <span className="hidden rounded border border-white/30 bg-black/40 px-1 text-[10px] font-extrabold text-white/80 md:inline" title="R: trocar">
            R
          </span>
        </div>
        {inMud && (
          <div className="rounded-lg border border-amber-600/60 bg-stone-900/85 px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-wider text-amber-300">
            Na lama (mais devagar)
          </div>
        )}
      </div>

      {/* Direita: Jogadores, Ping & Sair */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-3 rounded-xl border-2 border-candongueiro-white/80 bg-candongueiro-navy/85 px-3 py-1.5 text-sm font-extrabold backdrop-blur-xs">
          <span className="flex items-center gap-1.5 text-candongueiro-white">
            <UsersIcon className="h-4 w-4 text-accent-yellow" />
            {playerCount}/{MAX_PLAYERS}
          </span>
          <span className="text-white/30">|</span>
          <span className={pingColor}>{pingMs} ms</span>
        </div>

        <button
          type="button"
          onClick={() => router.push("/")}
          className="pointer-events-auto rounded-xl border-b-3 border-accent-red-dark bg-accent-red px-3 py-1.5 text-sm font-extrabold uppercase tracking-wider text-white transition active:translate-y-0.5 active:border-b-0"
        >
          Sair
        </button>
      </div>
    </div>
  );
}

/** Um lugar do inventário: ícone, nome, utilizações que restam e "Q" no que sai a seguir. */
function ItemSlot({ kind, uses, count, active }: { kind: WeaponKind | null; uses: number; count: number; active: boolean }) {
  const spec = kind ? ITEMS[kind] : null;
  const frame = active ? "border-accent-yellow bg-amber-950/90 text-amber-100" : "border-white/25 bg-black/55 text-white/75";
  return (
    <div className={`relative flex min-w-[5.5rem] items-center gap-1.5 rounded-lg border-2 py-0.5 pl-1 pr-2 ${frame}`}>
      {spec && kind ? <ItemIcon kind={kind} className={active ? "h-6 w-6" : "h-5 w-5"} /> : <span className="h-6 w-6" />}
      <div className="flex flex-col leading-none">
        <span className={`text-[9px] font-bold uppercase tracking-wider ${active ? "text-accent-yellow" : "text-white/50"}`}>
          {active ? "Na mão" : "Guardado"}
          {spec?.shield ? " · escudo" : ""}
        </span>
        <span className="text-xs font-extrabold uppercase tracking-wider">{spec ? spec.label : "Vazio"}</span>
        {/* durabilidade (golpes, vida do escudo ou balas) */}
        {spec && spec.durability > 0 && (
          <span className="mt-0.5 block h-1 w-14 overflow-hidden rounded-full bg-white/15" aria-label={`${uses} de ${spec.durability}`}>
            <span
              className={`block h-full rounded-full ${uses / spec.durability > 0.34 ? "bg-amber-300" : "bg-red-400"}`}
              style={{ width: `${Math.min(100, (uses / spec.durability) * 100)}%` }}
            />
          </span>
        )}
      </div>
      {count > 1 && <span className="font-display text-sm text-white">x{count}</span>}
      {active && spec && (
        <span className="absolute -right-1.5 -top-1.5 rounded border border-white/50 bg-black/70 px-1 text-[9px] font-extrabold text-white" title="Q: atirar">
          Q
        </span>
      )}
    </div>
  );
}
