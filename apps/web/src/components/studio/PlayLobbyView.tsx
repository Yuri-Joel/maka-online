"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  BOT_DIFFICULTIES,
  BOT_DIFFICULTY_LABEL,
  SQUAD_SIZE_DEFAULT,
  SQUAD_SIZE_MAX,
  SQUAD_SIZE_MIN,
  TEAM_SIZE_DEFAULT,
  TEAM_SIZE_MAX,
  TEAM_SIZE_MIN,
  type BotDifficulty,
  type MapId,
  type Team,
} from "@maka/shared";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AvatarAnim } from "@/components/game/avatar/Avatar";
import {
  ChevronRightIcon,
  CloseIcon,
  PlayIcon,
  ShirtIcon,
  ShuffleIcon,
  UsersIcon,
} from "@/components/icons/MakaIcons";
import { StudioBottomBar } from "@/components/studio/StudioBottomBar";
import { StudioTopBar } from "@/components/studio/StudioTopBar";
import { MapIllustration } from "@/components/ui/MapPicker";
import { NicknameModal } from "@/components/ui/NicknameModal";
import { LOBBY_MAP_CARDS, pickRandomLobbyMap } from "@/lib/mapsRegistry";
import { TEAM_META, generateRoomCode } from "@/lib/playerSession";
import { useStudioProfile } from "@/lib/useStudioProfile";

const StudioBackdrop3D = dynamic(() => import("@/components/studio/StudioBackdrop3D"), {
  ssr: false,
});

type LobbyMode = "quick" | "team" | "squads";
type MapSelection = MapId | "random";

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const MODE_OPTIONS: readonly { id: LobbyMode; title: string; subtitle: string; tag: string }[] = [
  { id: "quick", title: "Jogo Rápido", subtitle: "Todos contra todos · Entrada imediata", tag: "PÚBLICO" },
  { id: "team", title: "Equipas", subtitle: "Candongueiro Azul vs Bairro Vermelho", tag: "EQUIPAS" },
  { id: "squads", title: "Esquadrões", subtitle: "1 contra 1 com esquadrão de bots", tag: "TÁTICO" },
];

const POSES: readonly { id: AvatarAnim; label: string }[] = [
  { id: "idle", label: "Parado" },
  { id: "punch_l", label: "Soco" },
  { id: "hook", label: "Gancho" },
  { id: "talk", label: "Falar" },
];

export function PlayLobbyView() {
  const router = useRouter();
  const profile = useStudioProfile();

  const [mode, setMode] = useState<LobbyMode>("quick");
  const [selectedMap, setSelectedMap] = useState<MapSelection>("random");
  const [teamSize, setTeamSize] = useState(TEAM_SIZE_DEFAULT);
  const [squadSize, setSquadSize] = useState(SQUAD_SIZE_DEFAULT);
  const [difficulty, setDifficulty] = useState<BotDifficulty>("normal");

  const [selectorOpen, setSelectorOpen] = useState(false);
  const [nicknameOpen, setNicknameOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<"play" | { joinCode: string } | null>(null);
  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [codeError, setCodeError] = useState("");

  const [previewAnim, setPreviewAnim] = useState<AvatarAnim>("idle");
  const [actionId, setActionId] = useState(0);

  function triggerAnim(anim: AvatarAnim) {
    setPreviewAnim(anim);
    setActionId((n) => n + 1);
  }

  function launchSelectedGame() {
    if (mode === "quick") {
      const mapQuery = selectedMap !== "random" ? `&map=${selectedMap}` : "";
      router.push(`/jogo?quick=1${mapQuery}`);
      return;
    }
    const chosenMap = selectedMap === "random" ? pickRandomLobbyMap() : selectedMap;
    const code = generateRoomCode();
    if (mode === "team") {
      router.push(`/jogo?room=${code}&create=1&mode=team&size=${teamSize}&map=${chosenMap}`);
      return;
    }
    router.push(
      `/jogo?room=${code}&create=1&mode=squads&size=${squadSize}&diff=${difficulty}&map=${chosenMap}`,
    );
  }

  function handlePlayClick() {
    if (!profile.nickname.trim()) {
      setPendingAction("play");
      setNicknameOpen(true);
      return;
    }
    launchSelectedGame();
  }

  function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = roomCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.length < 4) {
      setCodeError("Código inválido (mín. 4 caracteres).");
      return;
    }
    setCodeError("");
    if (!profile.nickname.trim()) {
      setPendingAction({ joinCode: cleaned });
      setNicknameOpen(true);
      return;
    }
    router.push(`/jogo?room=${cleaned}`);
  }

  function handleNicknameSaved(savedName: string, savedTeam: Team) {
    profile.updateNicknameAndTeam(savedName, savedTeam);
    if (pendingAction === "play") {
      setPendingAction(null);
      launchSelectedGame();
    } else if (pendingAction && typeof pendingAction === "object") {
      const code = pendingAction.joinCode;
      setPendingAction(null);
      router.push(`/jogo?room=${code}`);
    }
  }

  const activeModeTitle =
    mode === "quick"
      ? "JOGO RÁPIDO"
      : mode === "team"
        ? `EQUIPAS ${teamSize}v${teamSize}`
        : `ESQUADRÕES · ${squadSize} BOTS`;

  const activeMapCard = selectedMap === "random" ? null : LOBBY_MAP_CARDS.find((m) => m.id === selectedMap);
  const activeMapTitle = activeMapCard ? activeMapCard.name : "Mapa Aleatório";
  const activeMapSub = activeMapCard ? activeMapCard.subtitle : "Bairro, Ilha de Luanda ou Golf 2";

  return (
    <div className="studio-backdrop relative flex min-h-screen flex-col justify-between overflow-x-hidden text-candongueiro-white">
      {/* Palco 3D em ecrã inteiro (sem caixas nem bordas) */}
      <StudioBackdrop3D
        look={profile.look}
        previewAnim={previewAnim}
        actionId={actionId}
        stageSide="right"
      />

      {/* Barra Superior Flutuante */}
      <StudioTopBar
        active="jogar"
        level={profile.level}
        xp={profile.xp}
        nickname={profile.nickname}
        team={profile.team}
        portrait={profile.selectedPreset?.portrait}
        lockerDirty={profile.isDirty}
        onOpenNickname={() => {
          setPendingAction(null);
          setNicknameOpen(true);
        }}
      />

      {/* Camada principal flutuante (aberta sobre o estúdio) */}
      <main className="pointer-events-none relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-between px-4 py-4 sm:px-8 sm:py-6">
        {/* Topo esquerdo: Marca de temporada / bairro */}
        <div className="pointer-events-auto max-w-md pt-1 sm:pt-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#020B24]/55 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.2em] text-accent-yellow backdrop-blur-sm">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Fila da Água · Luanda
          </div>
          <h1 className="mt-2 font-display text-4xl italic leading-none tracking-wide text-candongueiro-white drop-shadow-[0_4px_14px_rgba(2,11,36,0.65)] sm:text-5xl">
            MAKA <span className="text-accent-yellow">ONLINE</span>
          </h1>
          <p className="mt-1.5 text-sm font-semibold text-white/80 drop-shadow sm:text-base">
            Entra no bairro, junta os teus amigos e defende o teu lugar.
          </p>
        </div>

        {/* Zona inferior (alinhamento estilo Fortnite Lobby): Esquerda = Descoberta/Modo/Código | Direita = Identidade + JOGAR */}
        <div className="mt-44 flex flex-col gap-5 sm:mt-48 lg:mt-0 lg:flex-row lg:items-end lg:justify-between">
          {/* Esquerda inferior: Tile de Modo/Mapa + Código rápido */}
          <div className="pointer-events-auto flex w-full max-w-sm flex-col gap-2.5">
            <div className="overflow-hidden rounded-2xl bg-[#041338]/75 shadow-2xl backdrop-blur-md">
              <div className="flex items-center gap-3 p-3">
                <div className="w-24 shrink-0">
                  {selectedMap === "random" ? (
                    <div className="flex h-14 w-full items-center justify-center rounded-lg bg-gradient-to-br from-candongueiro-blue/80 to-[#06183b]">
                      <ShuffleIcon className="h-7 w-7 text-accent-yellow" />
                    </div>
                  ) : (
                    <MapIllustration id={selectedMap} className="h-14 w-full" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-accent-yellow">
                    {activeMapTitle}
                  </p>
                  <p className="truncate font-display text-lg italic leading-tight text-candongueiro-white">
                    {activeModeTitle}
                  </p>
                  <p className="truncate text-xs font-semibold text-white/75">{activeMapSub}</p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 bg-[#020B24]/55 px-3 py-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-white/75">
                  {mode === "team"
                    ? `Equipa ${profile.team === "blue" ? "Azul" : "Vermelha"}`
                    : mode === "squads"
                      ? `Bots: ${BOT_DIFFICULTY_LABEL[difficulty]}`
                      : "Até 12 lutadores"}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectorOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#DCEBFF] px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-[#05163B] transition hover:bg-white"
                >
                  Alterar
                  <ChevronRightIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Entrada rápida por código ou sala privada */}
            <form onSubmit={handleJoinSubmit} className="flex items-center gap-2 rounded-xl bg-[#020B24]/70 p-1.5 backdrop-blur-md">
              <input
                type="text"
                maxLength={8}
                value={roomCodeInput}
                onChange={(e) => {
                  setRoomCodeInput(e.target.value.toUpperCase());
                  if (codeError) setCodeError("");
                }}
                placeholder="CÓDIGO DA SALA (EX: K9M2P4)"
                aria-label="Código da sala"
                className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-xs font-extrabold uppercase tracking-widest text-accent-yellow placeholder:font-bold placeholder:tracking-wider placeholder:text-white/45 focus:outline-none"
              />
              <button
                type="submit"
                className="shrink-0 rounded-lg bg-white/15 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-candongueiro-white transition hover:bg-white/25"
              >
                Entrar
              </button>
            </form>
            {codeError && <p className="text-xs font-bold text-accent-red">{codeError}</p>}
          </div>

          {/* Direita inferior: Placa do Lutador + Botão JOGAR gigante estilo Fortnite */}
          <div className="pointer-events-auto flex w-full flex-col items-stretch sm:w-auto sm:min-w-[300px] lg:items-end">
            <div className="mb-3 lg:text-right">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#7CC4FF]">
                ESTILO MAKA ONLINE
              </p>
              <p className="font-display text-3xl italic leading-none tracking-wide text-candongueiro-white drop-shadow-[0_3px_10px_rgba(2,11,36,0.75)]">
                {profile.nickname || "CONVIDADO"}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 lg:justify-end">
                <span className="rounded bg-[#020B24]/75 px-2 py-0.5 text-[11px] font-extrabold text-accent-yellow backdrop-blur-xs">
                  NV {profile.level} · +{profile.bonusPct}% DANO
                </span>
                <span className="rounded bg-[#020B24]/75 px-2 py-0.5 text-[11px] font-bold text-white/85 backdrop-blur-xs">
                  {TEAM_META[profile.team].label}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handlePlayClick}
              className="flex w-full items-center justify-center gap-3 rounded-2xl bg-[#FFD100] px-10 py-4 font-display text-2xl italic tracking-wider text-[#05163B] shadow-[0_10px_30px_rgba(255,209,0,0.35)] transition hover:scale-[1.02] hover:bg-[#ffe033] active:scale-[0.99]"
            >
              <PlayIcon className="h-7 w-7" />
              JOGAR
            </button>

            <div className="mt-2.5 grid w-full grid-cols-3 gap-2">
              <Link
                href="/avatares"
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#DCEBFF] px-2.5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#05163B] transition hover:bg-white"
              >
                Avatares
              </Link>
              <Link
                href="/balneario"
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#041338]/80 px-2.5 py-2 text-xs font-extrabold uppercase tracking-wider text-candongueiro-white backdrop-blur-md transition hover:bg-[#082261]"
              >
                <ShirtIcon className="h-3.5 w-3.5" />
                Peças
              </Link>
              <Link
                href="/salas"
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#041338]/80 px-2.5 py-2 text-xs font-extrabold uppercase tracking-wider text-candongueiro-white backdrop-blur-md transition hover:bg-[#082261]"
              >
                <UsersIcon className="h-3.5 w-3.5 text-accent-yellow" />
                Salas
              </Link>
            </div>
          </div>
        </div>
      </main>

      {/* Barra Inferior Flutuante */}
      <StudioBottomBar
        left={
          <>
            <span className="text-white/65">Equipa:</span>
            {(["blue", "red"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => profile.updateTeam(t)}
                aria-pressed={profile.team === t}
                className={`flex items-center gap-1 rounded-full px-2 py-0.5 transition ${
                  profile.team === t ? "bg-white/20 text-white" : "text-white/65 hover:text-white"
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: TEAM_META[t].primaryColor }} />
                {t === "blue" ? "Azul" : "Vermelho"}
              </button>
            ))}
            <span className="hidden text-white/30 sm:inline">|</span>
            <div className="hidden items-center gap-1 sm:flex">
              {POSES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => triggerAnim(p.id)}
                  className={`rounded-full px-2 py-0.5 transition ${
                    previewAnim === p.id ? "bg-candongueiro-blue text-white" : "text-white/70 hover:text-white"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </>
        }
        right={
          <>
            <span className="hidden text-white/65 sm:inline">Arrastar no fundo: Rodar 3D</span>
            <span className="hidden text-white/30 sm:inline">|</span>
            <Link href="/desenvolvedores" className="text-white/80 hover:text-accent-yellow">
              Desenvolvedores
            </Link>
          </>
        }
      />

      {/* Submenu Fullscreen de Modos & Mapas (estilo Discover / Selecionar Experiência) */}
      <Dialog.Root open={selectorOpen} onOpenChange={setSelectorOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-[#020B24]/85 backdrop-blur-md" />
          <Dialog.Content className="studio-scroll fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[94vw] max-w-4xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl bg-gradient-to-b from-[#082463] to-[#041338] p-6 shadow-2xl focus:outline-none sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#7CC4FF]">
                  Configuração da Partida
                </p>
                <Dialog.Title className="font-display text-3xl italic tracking-wide text-candongueiro-white">
                  ESCOLHER MODO E MAPA
                </Dialog.Title>
                <Dialog.Description className="sr-only">
                  Seleciona o modo de jogo, opções da equipa ou bots e o mapa do bairro.
                </Dialog.Description>
              </div>
              <Dialog.Close
                aria-label="Fechar"
                className="rounded-xl bg-white/10 p-2 text-candongueiro-white transition hover:bg-white/20"
              >
                <CloseIcon className="h-5 w-5" />
              </Dialog.Close>
            </div>

            {/* Modos de Jogo */}
            <div className="mt-6">
              <p className="text-xs font-extrabold uppercase tracking-widest text-white/70">1. Modo de Jogo</p>
              <div className="mt-2.5 grid gap-3 sm:grid-cols-3">
                {MODE_OPTIONS.map((opt) => {
                  const active = mode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMode(opt.id)}
                      className={`flex flex-col rounded-2xl p-4 text-left transition ${
                        active
                          ? "bg-[#DCEBFF] text-[#05163B] ring-3 ring-accent-yellow"
                          : "game-tile text-candongueiro-white"
                      }`}
                    >
                      <span
                        className={`inline-block self-start rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                          active ? "bg-[#05163B] text-accent-yellow" : "bg-[#020B24]/50 text-accent-yellow"
                        }`}
                      >
                        {opt.tag}
                      </span>
                      <span className="mt-2 font-display text-xl italic">{opt.title}</span>
                      <span className={`mt-1 text-xs font-semibold ${active ? "text-[#05163B]/80" : "text-white/80"}`}>
                        {opt.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Opções do Modo Selecionado */}
              {mode === "team" && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#020B24]/55 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-white/70">Jogadores:</span>
                    {range(TEAM_SIZE_MIN, TEAM_SIZE_MAX).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setTeamSize(n)}
                        className={`rounded-lg px-3 py-1 text-xs font-extrabold transition ${
                          teamSize === n ? "bg-accent-yellow text-[#05163B]" : "bg-white/10 text-white hover:bg-white/20"
                        }`}
                      >
                        {n}v{n}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-white/70">Equipa:</span>
                    {(["blue", "red"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => profile.updateTeam(t)}
                        className={`rounded-lg px-3 py-1 text-xs font-extrabold uppercase transition ${
                          profile.team === t
                            ? t === "blue"
                              ? "bg-candongueiro-blue text-white ring-2 ring-white"
                              : "bg-accent-red text-white ring-2 ring-white"
                            : "bg-white/10 text-white/75 hover:text-white"
                        }`}
                      >
                        {t === "blue" ? "Azul" : "Vermelha"}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {mode === "squads" && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#020B24]/55 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-white/70">Bots por lado:</span>
                    {range(SQUAD_SIZE_MIN, SQUAD_SIZE_MAX).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setSquadSize(n)}
                        className={`rounded-lg px-3 py-1 text-xs font-extrabold transition ${
                          squadSize === n ? "bg-accent-yellow text-[#05163B]" : "bg-white/10 text-white hover:bg-white/20"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-white/70">Dificuldade:</span>
                    {BOT_DIFFICULTIES.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDifficulty(d)}
                        className={`rounded-lg px-3 py-1 text-xs font-extrabold uppercase transition ${
                          difficulty === d ? "bg-[#DCEBFF] text-[#05163B]" : "bg-white/10 text-white/75 hover:text-white"
                        }`}
                      >
                        {BOT_DIFFICULTY_LABEL[d]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Mapas */}
            <div className="mt-6">
              <p className="text-xs font-extrabold uppercase tracking-widest text-white/70">2. Mapa do Bairro</p>
              <div className="mt-2.5 grid max-h-64 grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-4">
                <button
                  type="button"
                  aria-pressed={selectedMap === "random"}
                  onClick={() => setSelectedMap("random")}
                  className={`flex flex-col rounded-2xl p-3 text-left transition ${
                    selectedMap === "random"
                      ? "bg-[#DCEBFF] text-[#05163B] ring-3 ring-accent-yellow"
                      : "game-tile text-candongueiro-white"
                  }`}
                >
                  <div className="flex h-16 w-full items-center justify-center rounded-xl bg-[#041338]/75">
                    <ShuffleIcon className="h-8 w-8 text-accent-yellow" />
                  </div>
                  <span className="mt-2 font-display text-base italic">Aleatório</span>
                  <span className={`text-[11px] font-semibold ${selectedMap === "random" ? "text-[#05163B]/75" : "text-white/75"}`}>
                    Qualquer mapa
                  </span>
                </button>

                {LOBBY_MAP_CARDS.map((card) => {
                  const active = selectedMap === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedMap(card.id)}
                      className={`flex flex-col rounded-2xl p-3 text-left transition ${
                        active
                          ? "bg-[#DCEBFF] text-[#05163B] ring-3 ring-accent-yellow"
                          : "game-tile text-candongueiro-white"
                      }`}
                    >
                      <MapIllustration id={card.id} className="h-16 w-full" />
                      <div className="mt-2 flex items-center justify-between gap-1">
                        <span className="truncate font-display text-base italic">{card.name}</span>
                        <span
                          className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-white"
                          style={{ backgroundColor: card.accentHex }}
                        >
                          {card.badge}
                        </span>
                      </div>
                      <span className={`line-clamp-2 text-[11px] font-semibold ${active ? "text-[#05163B]/75" : "text-white/75"}`}>
                        {card.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-end gap-3">
              <Link
                href="/salas"
                className="rounded-xl bg-white/10 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-candongueiro-white hover:bg-white/20"
              >
                Criar Sala Privada
              </Link>
              <button
                type="button"
                onClick={() => setSelectorOpen(false)}
                className="rounded-xl bg-[#FFD100] px-6 py-2.5 font-display text-base italic tracking-wide text-[#05163B] shadow-lg transition hover:bg-[#ffe033]"
              >
                CONFIRMAR SELEÇÃO
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <NicknameModal
        open={nicknameOpen}
        onOpenChange={setNicknameOpen}
        initialNickname={profile.nickname}
        initialTeam={profile.team}
        onSaved={handleNicknameSaved}
      />
    </div>
  );
}
