"use client";

import {
  HEAT_MAX,
  HP_PER_LIFE,
  ITEMS,
  MAX_LIVES,
  MAX_PLAYERS,
  MODE_LABEL,
  isFreeForAll,
  SQUAD_ORDERS,
  SQUAD_ORDER_LABEL,
  TEAM_MIN_PLAYERS,
  levelBonus,
  streakBonus,
  type GameMode,
  type MapId,
  type SquadOrder,
  type Team,
  type WeaponKind,
} from "@maka/shared";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CAMERA_VIEW_LABEL, type CameraViewMode } from "@/components/game/CameraRig";
import { ItemIcon } from "@/components/icons/ItemIcon";
import {
  BackpackIcon,
  ChevronLeftIcon,
  ClockIcon,
  ControlsIcon,
  ExitIcon,
  FlameIcon,
  MusicIcon,
  SlidersIcon,
  TrophyIcon,
  UserIcon,
  UsersIcon,
  WaterDropIcon,
  WifiIcon,
} from "@/components/icons/MakaIcons";
import { LOBBY_MAP_CARDS } from "@/lib/mapsRegistry";
import { TEAM_META } from "@/lib/playerSession";

export type ConnectionStatus = "connecting" | "online" | "demo";

export interface HudRosterEntry {
  id: string;
  name: string;
  team: Team;
  kos: number;
  bot: boolean;
  isMe: boolean;
}

interface GameHudProps {
  playerName: string;
  team: Team;
  portrait?: string | null;
  level?: number;
  mapId?: MapId;
  roomCode: string;
  onInvite?: () => void;
  timeLeftMs: number;
  playerCount: number;
  hp?: number;
  lives?: number;
  /** vidas infinitas: uma barra só (a energia desta vida) e "∞" */
  infiniteLives?: boolean;
  heat?: number;
  policeActive?: boolean;
  policeCount?: number;
  weapon?: WeaponKind | null;
  weaponUses?: number;
  pocket?: WeaponKind | null;
  pocketUses?: number;
  weaponCount?: number;
  pocketCount?: number;
  swapping?: boolean;
  inMud?: boolean;
  hasWater?: boolean;
  nearWeaponLabel?: string | null;
  nearZungueira?: boolean;
  pingMs: number;
  status: ConnectionStatus;
  score: {
    mine: number;
    streak: number;
    level: number;
    red: number;
    blue: number;
    top: Array<{ name: string; kos: number; color: string }>;
  };
  match: {
    mode: GameMode;
    phase: "waiting" | "playing" | "ended";
    countdownS: number;
    teamSize: number;
    counts: Record<Team, number>;
    crews?: Array<{ crewId: string; name: string; count: number }>;
  };
  roster: HudRosterEntry[];
  quality: "high" | "low";
  onToggleQuality: () => void;
  /** música de suspense ligada? */
  musicOn?: boolean;
  onToggleMusic?: () => void;
  onToggleLegend: () => void;
  cameraMode: CameraViewMode;
  onCycleCamera: () => void;
  showMiniMap: boolean;
  onToggleMiniMap: () => void;
  onSwap: () => void;
  onDrop: () => void;
  onUse: () => void;
  onOrder?: (order: SquadOrder) => void;
  isTouch: boolean;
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
  portrait = null,
  level = 1,
  mapId = "bairro",
  roomCode,
  onInvite,
  timeLeftMs,
  playerCount,
  hp = HP_PER_LIFE,
  lives = MAX_LIVES,
  infiniteLives = false,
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
  hasWater = false,
  nearWeaponLabel = null,
  nearZungueira = false,
  pingMs,
  status,
  score,
  match,
  roster,
  quality,
  onToggleQuality,
  musicOn = true,
  onToggleMusic,
  onToggleLegend,
  cameraMode,
  onCycleCamera,
  showMiniMap,
  onToggleMiniMap,
  onSwap,
  onDrop,
  onUse,
  onOrder,
  isTouch,
}: GameHudProps) {
  const router = useRouter();
  const teamInfo = TEAM_META[team];
  const [drawerTab, setDrawerTab] = useState<"missao" | "sala">("missao");
  const [drawerManual, setDrawerManual] = useState<boolean | null>(null);
  const [bagOpen, setBagOpen] = useState(false);

  const drawerOpen = drawerManual ?? !isTouch;

  const pingColor =
    pingMs < 90
      ? "text-emerald-400"
      : pingMs < 180
        ? "text-accent-yellow"
        : "text-accent-red";

  const mapLabel = LOBBY_MAP_CARDS.find((m) => m.id === mapId)?.name ?? "Bairro";
  const streak = streakBonus(score.streak);
  const dmgBonusPct = Math.round((streak + levelBonus(score.level)) * 100);
  const activeSpec = weapon ? ITEMS[weapon] : null;
  const pocketSpec = pocket ? ITEMS[pocket] : null;

  return (
    <>
      {/* ========================= 1. TOPO: RETRATO ESQUERDA + TELEMETRIA DIREITA ========================= */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-2.5 sm:p-4">
        {/* TOPO ESQUERDO: Placa de Herói / Lutador estilo Arcade */}
        <div className="pointer-events-auto flex items-start gap-0 drop-shadow-[0_6px_14px_rgba(0,0,0,0.65)]">
          {/* Medalhão quadrado do lutador */}
          <div
            className="relative z-10 flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border-3 border-accent-yellow shadow-lg sm:h-16 sm:w-16"
            style={{
              background: `linear-gradient(145deg, ${teamInfo.primaryColor}, #071933 88%)`,
            }}
          >
            {portrait ? (
              <Image
                src={portrait}
                alt={playerName}
                fill
                unoptimized
                sizes="64px"
                className="object-cover object-top"
              />
            ) : (
              <UserIcon className="h-9 w-9 text-candongueiro-white drop-shadow sm:h-10 sm:w-10" />
            )}
            <span className="absolute bottom-0 left-0 z-10 rounded-tr-md border-r border-t border-[#071933] bg-accent-yellow px-1.5 py-0.5 font-display text-[10px] leading-none text-text-dark shadow">
              NV {level}
            </span>
          </div>

          {/* Barra inclinada ligada ao retrato */}
          <div className="-ml-2 flex flex-col pt-0.5">
            {/* Linha superior: Nome + Wifi + Ping + Estado */}
            <div className="flex items-center gap-2 rounded-tr-xl bg-[#051024]/90 py-1 pl-4 pr-3 backdrop-blur-xs">
              <span className="max-w-[120px] truncate text-sm font-extrabold uppercase tracking-wide text-candongueiro-white sm:max-w-[170px] sm:text-base">
                {playerName}
              </span>
              <span className={`inline-flex items-center gap-1 text-[11px] font-extrabold ${pingColor}`}>
                <WifiIcon className="h-3.5 w-3.5" />
                {status === "demo" ? "DEMO" : `${pingMs}ms`}
              </span>
              <span
                className={`hidden rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider sm:inline ${
                  status === "online"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : status === "connecting"
                      ? "bg-accent-yellow/20 text-accent-yellow"
                      : "bg-white/10 text-white/75"
                }`}
              >
                {status === "online" ? "ONLINE" : status === "connecting" ? "A LIGAR" : "LOCAL"}
              </span>
            </div>

            {/* Faixa dourada inclinada com vidas + HP + KOs */}
            <div className="-skew-x-12 border-y-2 border-white/60 bg-gradient-to-r from-[#FFD100] via-[#f5b800] to-[#ea8c00] py-1 pl-4 pr-3 shadow">
              <div className="skew-x-12 flex items-center gap-2">
                <div
                  className="flex items-center gap-1"
                  aria-label={infiniteLives ? `vidas infinitas, ${hp} de vida` : `${lives} vidas, ${hp} de vida`}
                >
                  {infiniteLives && <span className="font-display text-sm leading-none text-text-dark">∞</span>}
                  {Array.from({ length: infiniteLives ? 1 : MAX_LIVES }, (_, i) => {
                    if (infiniteLives) {
                      const fill = Math.max(0, Math.min(100, (hp / HP_PER_LIFE) * 100));
                      return (
                        <span key={i} className="h-2.5 w-20 overflow-hidden rounded-xs bg-[#071933]/45 sm:w-28">
                          <span
                            className={`block h-full transition-[width] duration-150 ${fill <= 30 ? "bg-accent-red" : "bg-emerald-500"}`}
                            style={{ width: `${fill}%` }}
                          />
                        </span>
                      );
                    }
                    const fill =
                      i < lives - 1
                        ? 100
                        : i === lives - 1
                          ? Math.max(0, Math.min(100, (hp / HP_PER_LIFE) * 100))
                          : 0;
                    const low = i === lives - 1 && fill <= 30;
                    return (
                      <span key={i} className="h-2.5 w-7 overflow-hidden rounded-xs bg-[#071933]/45 sm:w-9">
                        <span
                          className={`block h-full transition-[width] duration-150 ${
                            low ? "bg-accent-red" : "bg-emerald-500"
                          }`}
                          style={{ width: `${fill}%` }}
                        />
                      </span>
                    );
                  })}
                </div>
                <span className="font-display text-xs leading-none text-text-dark sm:text-sm">
                  {hp} HP
                </span>
                <span className="rounded bg-[#071933]/85 px-1.5 py-0.5 font-display text-[10px] leading-none text-accent-yellow">
                  {score.mine} KO
                </span>
                {streak > 0 && (
                  <span className="hidden rounded bg-accent-red px-1.5 py-0.5 font-display text-[10px] leading-none text-white sm:inline">
                    +{dmgBonusPct}% DANO
                  </span>
                )}
              </div>
            </div>

            {/* Micro-faixa inferior: Mapa + Código da Sala + Convidar */}
            <div className="mt-0.5 flex items-center gap-2 pl-3 text-[11px] font-bold text-white/90">
              <span className="rounded bg-[#051024]/75 px-2 py-0.5 backdrop-blur-xs">
                {mapLabel} · <strong className="text-accent-yellow">{roomCode || "PÚBLICA"}</strong>
              </span>
              {onInvite && (
                <button
                  type="button"
                  onClick={onInvite}
                  className="rounded bg-accent-yellow px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-text-dark shadow hover:brightness-105"
                >
                  + Convidar
                </button>
              )}
            </div>
          </div>
        </div>

        {/* TOPO DIREITO: Pílulas inclinadas de telemetria + linha de ícones rápidos */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          {/* Linha 1: Relógio · MAKA · Placar · Jogadores */}
          <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
            {/* Relógio */}
            <div className="flex items-center gap-1.5 rounded-full border border-white/25 bg-[#051024]/85 px-2.5 py-1 shadow-lg backdrop-blur-xs">
              <ClockIcon className="h-4 w-4 text-accent-yellow" />
              <span className="font-display text-sm tracking-wider text-accent-yellow sm:text-base">
                {formatTimer(timeLeftMs)}
              </span>
            </div>

            {/* MAKA / Polícia */}
            <div className="flex items-center gap-1.5 rounded-full border border-white/25 bg-[#051024]/85 px-2.5 py-1 shadow-lg backdrop-blur-xs">
              <FlameIcon className={`h-4 w-4 ${policeActive ? "animate-pulse text-accent-red" : "text-accent-yellow"}`} />
              <span className={`text-[11px] font-extrabold uppercase ${policeActive ? "text-accent-red" : "text-white"}`}>
                {policeActive ? `POLÍCIA (${policeCount})` : `${heat}%`}
              </span>
              <span className="hidden h-2 w-12 overflow-hidden rounded-full bg-white/15 sm:block">
                <span
                  className={`block h-full transition-[width] duration-150 ${
                    policeActive ? "bg-accent-red" : heat > 70 ? "bg-orange-400" : "bg-accent-yellow"
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, (heat / HEAT_MAX) * 100))}%` }}
                />
              </span>
            </div>

            {/* Placar rápido */}
            {status === "online" && (
              <div className="hidden items-center gap-1.5 rounded-full border border-white/25 bg-[#051024]/85 px-2.5 py-1 text-xs font-extrabold shadow-lg backdrop-blur-xs md:flex">
                <TrophyIcon className="h-3.5 w-3.5 text-accent-yellow" />
                {isFreeForAll(match.mode) ? (
                  <span className="text-candongueiro-white">
                    {score.top[0] ? `${score.top[0].name} ${score.top[0].kos}` : `${score.mine} KOs`}
                  </span>
                ) : (
                  <span>
                    <span className="text-rose-400">V {score.red}</span>
                    <span className="mx-1 text-white/40">×</span>
                    <span className="text-sky-400">{score.blue} A</span>
                  </span>
                )}
              </div>
            )}

            {/* Jogadores */}
            <div className="flex items-center gap-1.5 rounded-full border border-white/25 bg-[#051024]/85 px-2.5 py-1 text-xs font-extrabold text-candongueiro-white shadow-lg backdrop-blur-xs">
              <UsersIcon className="h-3.5 w-3.5 text-accent-yellow" />
              <span>
                {playerCount}/{MAX_PLAYERS}
              </span>
            </div>
          </div>

          {/* Linha 2: Botões rápidos com ícone + legenda (estilo fila superior direita da imagem) */}
          <div className="flex items-center gap-1.5">
            {onInvite && (
              <HudActionTile
                label="Convidar"
                onClick={onInvite}
                accent="bg-candongueiro-blue border-sky-300/70 text-white"
                icon={<UsersIcon className="h-4 w-4" />}
              />
            )}
            <HudActionTile
              label={cameraMode === "iso" ? "Atual" : cameraMode === "second" ? "2ª P." : "1ª P."}
              onClick={onCycleCamera}
              accent={
                cameraMode === "iso"
                  ? "bg-[#081a38]/90 border-white/30 text-candongueiro-white"
                  : "bg-accent-yellow border-white text-text-dark"
              }
              icon={<CameraEyeIcon className="h-4 w-4" />}
              title={`Visão: ${CAMERA_VIEW_LABEL[cameraMode]} (tecla V)`}
            />
            <HudActionTile
              label="Mapa"
              onClick={onToggleMiniMap}
              accent={
                showMiniMap
                  ? "bg-candongueiro-blue border-accent-yellow text-accent-yellow"
                  : "bg-[#081a38]/90 border-white/30 text-white/75"
              }
              icon={<MiniMapIcon className="h-4 w-4" />}
              title="Pré-visualização do mapa (tecla M)"
            />
            <HudActionTile
              label={quality === "high" ? "Alta" : "Baixa"}
              onClick={onToggleQuality}
              accent="bg-[#081a38]/90 border-white/30 text-accent-yellow"
              icon={<SlidersIcon className="h-4 w-4" />}
            />
            {onToggleMusic && (
              <HudActionTile
                label={musicOn ? "Música" : "Sem música"}
                onClick={onToggleMusic}
                accent={
                  musicOn
                    ? "bg-candongueiro-blue border-accent-yellow text-accent-yellow"
                    : "bg-[#081a38]/90 border-white/30 text-white/75"
                }
                icon={<MusicIcon className="h-4 w-4" off={!musicOn} />}
                title="Música de suspense (liga/desliga)"
              />
            )}
            <HudActionTile
              label="Teclas"
              onClick={onToggleLegend}
              accent="bg-[#081a38]/90 border-white/30 text-candongueiro-white"
              icon={<ControlsIcon className="h-4 w-4" />}
            />
            <HudActionTile
              label="Sair"
              onClick={() => router.push("/")}
              accent="bg-accent-red border-rose-300/70 text-white"
              icon={<ExitIcon className="h-4 w-4" />}
            />
          </div>
        </div>
      </div>

      {/* ========================= 2. GAVETA MÉDIA ESQUERDA (MISSÃO / SALA) ========================= */}
      <aside className="pointer-events-none fixed left-0 top-[7.5rem] z-20 flex items-start sm:top-[7.8rem]">
        {!drawerOpen ? (
          <button
            type="button"
            onClick={() => setDrawerManual(true)}
            className="pointer-events-auto ml-2.5 flex items-center gap-1.5 rounded-xl border-2 border-accent-yellow/80 bg-[#051024]/85 px-2.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-accent-yellow shadow-lg backdrop-blur-md"
          >
            <span>{match.phase === "waiting" ? `Espera ${match.countdownS}s` : "Missão"}</span>
          </button>
        ) : (
          <div className="pointer-events-auto ml-2.5 flex items-stretch drop-shadow-xl">
            <div className="w-60 overflow-hidden rounded-r-2xl rounded-bl-2xl border-2 border-white/25 bg-[#051024]/82 backdrop-blur-md sm:w-64">
              {/* Abas inclinadas estilo 任務 / 組織 */}
              <div className="flex border-b border-white/15 bg-black/35">
                <button
                  type="button"
                  onClick={() => setDrawerTab("missao")}
                  className={`flex-1 py-1.5 text-xs font-extrabold uppercase tracking-wider transition ${
                    drawerTab === "missao"
                      ? "bg-accent-yellow text-text-dark"
                      : "text-white/75 hover:bg-white/10"
                  }`}
                >
                  Missão
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab("sala")}
                  className={`flex-1 py-1.5 text-xs font-extrabold uppercase tracking-wider transition ${
                    drawerTab === "sala"
                      ? "bg-accent-yellow text-text-dark"
                      : "text-white/75 hover:bg-white/10"
                  }`}
                >
                  Sala ({roster.length || playerCount})
                </button>
              </div>

              {drawerTab === "missao" ? (
                <div className="space-y-2 p-2.5 text-xs">
                  {match.phase === "waiting" ? (
                    <div className="rounded-lg bg-accent-yellow/15 p-2 text-candongueiro-white">
                      <p className="font-extrabold uppercase text-accent-yellow">
                        {MODE_LABEL[match.mode]} · {match.countdownS}s
                      </p>
                      {match.mode === "team" ? (
                        <p className="mt-0.5 text-[11px] font-bold">
                          Vermelho {match.counts.red}/{match.teamSize} · Azul {match.counts.blue}/{match.teamSize}
                          <span className="block text-[10px] text-white/65">
                            Menos de {TEAM_MIN_PLAYERS} por lado passa a todos contra todos.
                          </span>
                        </p>
                      ) : match.mode === "crews" ? (
                        <p className="mt-0.5 text-[11px] font-bold">
                          {(match.crews ?? []).map((c) => `${c.name} ${c.count}`).join(" · ") || "Ainda ninguém"}
                          <span className="block text-[10px] text-white/65">
                            Começa com 2 grupos de 2 ou mais jogadores.
                          </span>
                        </p>
                      ) : (
                        <p className="mt-0.5 text-[11px] font-semibold text-white/80">
                          À espera de adversário (ou entra líder bot).
                        </p>
                      )}
                    </div>
                  ) : (
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-accent-yellow">
                        Top Lutadores
                      </p>
                      {score.top.length === 0 ? (
                        <p className="mt-0.5 text-[11px] font-semibold text-white/70">
                          Derruba adversários para liderar a fila!
                        </p>
                      ) : (
                        <ul className="mt-1 space-y-0.5">
                          {score.top.slice(0, 3).map((t, idx) => (
                            <li key={`${t.name}-${idx}`} className="flex items-center justify-between text-[11px] font-bold">
                              <span className="flex items-center gap-1.5 truncate">
                                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: t.color }} />
                                <span className="truncate">
                                  {idx + 1}º {t.name}
                                </span>
                              </span>
                              <span className="text-accent-yellow">{t.kos} KO</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Alertas de campo (lama, água, objeto perto) */}
                  {(inMud || hasWater || nearZungueira || nearWeaponLabel) && (
                    <div className="space-y-1 border-t border-white/10 pt-1.5 text-[11px] font-extrabold">
                      {nearWeaponLabel && (
                        <button
                          type="button"
                          onClick={onUse}
                          className="w-full rounded bg-amber-500/25 px-2 py-1 text-left text-amber-200 hover:bg-amber-500/35"
                        >
                          {match.phase === "waiting"
                            ? `Aguarda início para apanhar ${nearWeaponLabel}`
                            : `[E] Apanhar ${nearWeaponLabel}`}
                        </button>
                      )}
                      {(hasWater || nearZungueira) && (
                        <button
                          type="button"
                          onClick={onUse}
                          className="w-full rounded bg-sky-500/25 px-2 py-1 text-left text-sky-200 hover:bg-sky-500/35"
                        >
                          [E] {hasWater ? "Dar água a colega / beber" : "Comprar água à zungueira"}
                        </button>
                      )}
                      {inMud && (
                        <div className="rounded bg-stone-700/60 px-2 py-1 text-amber-300">
                          Terreno pesado (mais devagar)
                        </div>
                      )}
                    </div>
                  )}

                  {/* Ordens no modo esquadrões */}
                  {match.mode === "squads" && onOrder && (
                    <div className="border-t border-white/10 pt-1.5">
                      <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-white/65">
                        Ordens ao Esquadrão
                      </p>
                      <div className="grid grid-cols-3 gap-1">
                        {SQUAD_ORDERS.map((o, i) => (
                          <button
                            key={o}
                            type="button"
                            onClick={() => onOrder(o)}
                            className="rounded bg-white/10 px-1.5 py-1 text-[10px] font-extrabold uppercase text-white hover:bg-accent-yellow hover:text-text-dark"
                          >
                            {i + 1} {SQUAD_ORDER_LABEL[o]}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="studio-scroll max-h-44 space-y-1 overflow-y-auto p-2.5 text-xs">
                  {roster.length === 0 ? (
                    <p className="text-[11px] font-semibold text-white/65">A sincronizar lutadores...</p>
                  ) : (
                    roster.map((r) => (
                      <div
                        key={r.id}
                        className={`flex items-center justify-between rounded px-2 py-1 text-[11px] font-bold ${
                          r.isMe ? "bg-accent-yellow/20 text-accent-yellow" : "bg-white/5 text-white/90"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: TEAM_META[r.team].primaryColor }}
                          />
                          <span className="truncate">{r.name}</span>
                          {r.bot && <span className="rounded bg-white/15 px-1 text-[9px] text-white/75">BOT</span>}
                        </span>
                        <span className="shrink-0 text-white/75">{r.kos} KO</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Aba amarela lateral de recolher (como na imagem) */}
            <button
              type="button"
              onClick={() => setDrawerManual(false)}
              aria-label="Recolher painel"
              className="flex w-5 items-center justify-center rounded-r-lg bg-accent-yellow text-text-dark shadow hover:brightness-105"
            >
              <ChevronLeftIcon className="h-4 w-4" />
            </button>
          </div>
        )}
      </aside>

      {/* ========================= 3. INVENTÁRIO / ITENS EQUIPADOS ========================= */}
      {isTouch ? (
        /* Mobile: faixa compacta em cima ao centro para não colidir com MobileControls em baixo */
        <div className="pointer-events-none fixed inset-x-0 top-[4.8rem] z-20 flex justify-center px-3">
          <div className={`pointer-events-auto flex items-center gap-1.5 transition-opacity ${swapping ? "opacity-60" : ""}`}>
            <CompactItemChip kind={weapon} uses={weaponUses} count={weaponCount} active />
            <button type="button" onClick={onSwap} className="text-left">
              <CompactItemChip kind={pocket} uses={pocketUses} count={pocketCount} active={false} />
            </button>
          </div>
        </div>
      ) : (
        /* Desktop: Dock de Itens & Ações no canto inferior direito (estilo barra inferior da imagem) */
        <div className="pointer-events-auto fixed bottom-3 right-3 z-20 flex items-end gap-2">
          {bagOpen && (
            <div className="absolute bottom-18 right-0 w-72 rounded-2xl border-2 border-accent-yellow bg-[#051024]/95 p-3 shadow-2xl backdrop-blur-md">
              <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                <span className="font-display text-sm tracking-wider text-accent-yellow">MOCHILA &amp; DICAS</span>
                <button type="button" onClick={() => setBagOpen(false)} className="text-xs font-bold text-white/70 hover:text-white">
                  ✕
                </button>
              </div>
              <div className="mt-2 space-y-2 text-xs">
                <div className="rounded-lg bg-white/5 p-2">
                  <p className="font-extrabold text-accent-yellow">Na mão: {activeSpec ? activeSpec.label : "Punhos livres"}</p>
                  <p className="text-[11px] font-semibold text-white/75">
                    {activeSpec
                      ? `Dano mão: ${activeSpec.gun?.damage ?? activeSpec.melee?.damage ?? 0} · Atirar (Q): ${activeSpec.thrown.damage} · Usos: ${weaponUses}/${activeSpec.durability}`
                      : "Usa J para soco, L para agarrar e Espaço para defender."}
                  </p>
                </div>
                <div className="rounded-lg bg-white/5 p-2">
                  <p className="font-extrabold text-sky-300">Guardado: {pocketSpec ? pocketSpec.label : "Vazio"}</p>
                  <p className="text-[11px] font-semibold text-white/75">
                    Prime R para trocar com o item da mão ou G para largar.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Barra com os slots visuais */}
          <div className={`flex items-end gap-1.5 rounded-2xl border-2 border-white/25 bg-[#051024]/85 p-1.5 shadow-2xl backdrop-blur-md transition-opacity ${swapping ? "opacity-60" : ""}`}>
            {/* Slot Ativo (Na mão) */}
            <DockSlot
              label={activeSpec ? activeSpec.label : "Punhos"}
              sub={activeSpec?.shield ? "Escudo" : "Na mão"}
              hotkey={activeSpec ? "Q" : "J"}
              active
              kind={weapon}
              uses={weaponUses}
              durability={activeSpec?.durability ?? 0}
              count={weaponCount}
            />

            {/* Slot Guardado (R para trocar) */}
            <DockSlot
              label={pocketSpec ? pocketSpec.label : "Vazio"}
              sub="Guardado"
              hotkey="R"
              active={false}
              kind={pocket}
              uses={pocketUses}
              durability={pocketSpec?.durability ?? 0}
              count={pocketCount}
              onClick={onSwap}
            />

            {/* Usar (E): apanhar objecto perto ou água */}
            {(() => {
              const pickupReady = !!nearWeaponLabel && match.phase !== "waiting";
              return (
                <button
                  type="button"
                  onClick={onUse}
                  title={pickupReady ? `E: Apanhar ${nearWeaponLabel}` : "E: Comprar, dar ou beber água"}
                  className={`relative flex h-14 w-14 flex-col items-center justify-center rounded-xl border-2 transition ${
                    pickupReady
                      ? "border-accent-yellow bg-amber-500/85 text-text-dark shadow-[0_0_15px_rgba(255,209,0,0.45)]"
                      : hasWater || nearZungueira
                        ? "border-sky-300 bg-sky-600/80 text-white shadow-[0_0_15px_rgba(56,189,248,0.45)]"
                        : "border-white/20 bg-white/5 text-white/65 hover:border-white/40 hover:text-white"
                  }`}
                >
                  <span
                    className={`absolute left-1 top-0.5 text-[9px] font-extrabold ${
                      pickupReady ? "text-text-dark" : "text-sky-200"
                    }`}
                  >
                    E
                  </span>
                  {pickupReady ? <BackpackIcon className="h-5 w-5" /> : <WaterDropIcon className="h-5 w-5" />}
                  <span className="mt-0.5 text-[9px] font-extrabold uppercase">
                    {pickupReady ? "Apanhar" : "Água"}
                  </span>
                </button>
              );
            })()}

            {/* Largar (G) */}
            {weapon && (
              <button
                type="button"
                onClick={onDrop}
                title="G: Largar objeto da mão"
                className="relative flex h-14 w-12 flex-col items-center justify-center rounded-xl border-2 border-white/20 bg-white/5 text-white/75 transition hover:border-accent-red hover:bg-accent-red/20 hover:text-white"
              >
                <span className="absolute left-1 top-0.5 text-[9px] font-extrabold text-white/60">G</span>
                <span className="font-display text-xs">LARGAR</span>
              </button>
            )}
          </div>

          {/* Medalhão angular amarelo estilo "探索 / Mochila" da imagem */}
          <button
            type="button"
            onClick={() => setBagOpen((v) => !v)}
            title="Detalhes dos itens equipados"
            className="flex h-16 w-16 flex-col items-center justify-center rounded-2xl border-3 border-white/85 bg-gradient-to-br from-[#FFD100] to-[#ea8c00] text-text-dark shadow-2xl transition hover:scale-105"
          >
            <BackpackIcon className="h-7 w-7" />
            <span className="font-display text-[10px] leading-none tracking-wider">ITENS</span>
          </button>
        </div>
      )}
    </>
  );
}

function HudActionTile({
  label,
  icon,
  accent,
  onClick,
  title,
}: {
  label: string;
  icon: React.ReactNode;
  accent: string;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="group flex flex-col items-center gap-0.5"
    >
      <span
        className={`flex h-8 w-8 items-center justify-center rounded-xl border-2 shadow-md transition group-hover:scale-105 ${accent}`}
      >
        {icon}
      </span>
      <span className="rounded bg-[#051024]/75 px-1 text-[9px] font-extrabold uppercase tracking-wider text-white/90">
        {label}
      </span>
    </button>
  );
}

function CameraEyeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  );
}

function MiniMapIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
      <line x1="9" y1="3" x2="9" y2="18" />
      <line x1="15" y1="6" x2="15" y2="21" />
    </svg>
  );
}

function DockSlot({
  label,
  sub,
  hotkey,
  active,
  kind,
  uses,
  durability,
  count,
  onClick,
}: {
  label: string;
  sub: string;
  hotkey: string;
  active: boolean;
  kind: WeaponKind | null;
  uses: number;
  durability: number;
  count: number;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <span className="absolute left-1.5 top-0.5 text-[9px] font-extrabold text-accent-yellow">{hotkey}</span>
      {count > 1 && (
        <span className="absolute right-1.5 top-0.5 font-display text-[11px] text-white">x{count}</span>
      )}
      <div className="mt-1 flex h-7 items-center justify-center">
        {kind ? <ItemIcon kind={kind} className="h-6 w-6" /> : <span className="text-[10px] font-bold text-white/30">—</span>}
      </div>
      <span className="w-full truncate px-1 text-center text-[10px] font-extrabold uppercase leading-tight text-white">
        {label}
      </span>
      {durability > 0 ? (
        <span className="mt-0.5 block h-1 w-14 overflow-hidden rounded-full bg-white/15">
          <span
            className={`block h-full rounded-full ${uses / durability > 0.34 ? "bg-accent-yellow" : "bg-accent-red"}`}
            style={{ width: `${Math.min(100, (uses / durability) * 100)}%` }}
          />
        </span>
      ) : (
        <span className="text-[8px] font-bold uppercase text-white/50">{sub}</span>
      )}
    </>
  );

  const classes = `relative flex h-14 w-20 flex-col items-center justify-center rounded-xl border-2 p-1 transition ${
    active
      ? "border-accent-yellow bg-amber-950/85 shadow-[0_0_12px_rgba(255,209,0,0.3)]"
      : "border-white/20 bg-white/5 hover:border-white/45"
  }`;

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={classes} title="R: trocar de lugar">
        {inner}
      </button>
    );
  }
  return <div className={classes}>{inner}</div>;
}

function CompactItemChip({
  kind,
  uses,
  count,
  active,
}: {
  kind: WeaponKind | null;
  uses: number;
  count: number;
  active: boolean;
}) {
  const spec = kind ? ITEMS[kind] : null;
  return (
    <div
      className={`flex items-center gap-1.5 rounded-lg border-2 px-2 py-0.5 backdrop-blur-xs ${
        active ? "border-accent-yellow bg-amber-950/90 text-amber-100" : "border-white/25 bg-[#051024]/85 text-white/75"
      }`}
    >
      {spec && kind ? <ItemIcon kind={kind} className="h-5 w-5" /> : <span className="h-5 w-5" />}
      <div className="leading-none">
        <span className="block text-[9px] font-extrabold uppercase text-white/65">
          {active ? "Mão" : "Bolso"}
        </span>
        <span className="block text-[11px] font-extrabold uppercase">{spec ? spec.label : "Vazio"}</span>
        {spec && spec.durability > 0 && (
          <span className="mt-0.5 block h-1 w-10 overflow-hidden rounded-full bg-white/15">
            <span
              className="block h-full bg-accent-yellow"
              style={{ width: `${Math.min(100, (uses / spec.durability) * 100)}%` }}
            />
          </span>
        )}
      </div>
      {count > 1 && <span className="font-display text-xs text-white">x{count}</span>}
    </div>
  );
}
