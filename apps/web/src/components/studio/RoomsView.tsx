"use client";

import {
  BOT_DIFFICULTIES,
  BOT_DIFFICULTY_LABEL,
  DEFAULT_MODE,
  PLAYABLE_MODES,
  SQUAD_SIZE_DEFAULT,
  SQUAD_SIZE_MAX,
  SQUAD_SIZE_MIN,
  TEAM_MIN_PLAYERS,
  TEAM_SIZE_DEFAULT,
  TEAM_SIZE_MAX,
  TEAM_SIZE_MIN,
  type BotDifficulty,
  type GameMode,
  type MapId,
  type Team,
} from "@maka/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CopyIcon, PlayIcon, ShuffleIcon, WhatsAppIcon } from "@/components/icons/MakaIcons";
import { FriendsPanel } from "@/components/social/FriendsPanel";
import { StudioBottomBar } from "@/components/studio/StudioBottomBar";
import { StudioTopBar } from "@/components/studio/StudioTopBar";
import { MapIllustration } from "@/components/ui/MapPicker";
import { NicknameModal } from "@/components/ui/NicknameModal";
import { LOBBY_MAP_CARDS, pickRandomLobbyMap } from "@/lib/mapsRegistry";
import { generateRoomCode } from "@/lib/playerSession";
import { useStudioProfile } from "@/lib/useStudioProfile";

const MODE_SHORT: Record<GameMode, string> = {
  team: "Equipas",
  ffa: "Todos contra todos (grupos)",
  squads: "Até 4 jogadores + bots",
  crews: "Grupo contra grupo",
};

const MODE_HELP: Record<GameMode, string> = {
  team: `Vermelho contra azul. Começa ao fim de 60 s; com menos de ${TEAM_MIN_PLAYERS} por equipa, passa a todos contra todos.`,
  ffa: "Até 12. Quem é do mesmo grupo luta do mesmo lado; o resto é rival. Ganha o lado com mais KOs em 5 minutos.",
  squads: "Até 4 jogadores, cada um com o seu esquadrão de bots, todos contra todos. Teclas 1, 2 e 3 dão ordens.",
  crews: "Modo amigos: cada um joga pelo seu grupo (escolhe-o em Grupos). Começa com pelo menos 2 grupos de 2 jogadores; os grupos podem ser desiguais. Ganha o grupo com mais KOs.",
};

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export function RoomsView() {
  const router = useRouter();
  const profile = useStudioProfile();

  const [createdCode, setCreatedCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [mode, setMode] = useState<GameMode>("ffa");
  const [teamSize, setTeamSize] = useState(TEAM_SIZE_DEFAULT);
  const [squadSize, setSquadSize] = useState(SQUAD_SIZE_DEFAULT);
  const [difficulty, setDifficulty] = useState<BotDifficulty>("normal");
  const [selectedMap, setSelectedMap] = useState<MapId>("bairro");

  const [nicknameOpen, setNicknameOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<"create" | { joinCode: string } | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.resolve().then(() => {
      if (alive) setCreatedCode((prev) => prev || generateRoomCode());
    });
    return () => {
      alive = false;
    };
  }, []);

  function getInviteUrl(code: string): string {
    const size =
      mode === "team"
        ? `&size=${teamSize}`
        : mode === "squads"
          ? `&size=${squadSize}&diff=${difficulty}`
          : "";
    const path = `/jogo?room=${code}&mode=${mode}${size}&map=${selectedMap}`;
    if (typeof window === "undefined") return path;
    return `${window.location.origin}${path}`;
  }

  function handleCopy(code: string) {
    if (typeof navigator === "undefined" || !code) return;
    navigator.clipboard?.writeText(getInviteUrl(code));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleWhatsAppInvite(code: string) {
    if (!code) return;
    const url = getInviteUrl(code);
    const text = `Bora na Fila da Água do Maka Online! Entra na minha sala com o código *${code}*: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  function launchCreatedRoom(overrideMap?: MapId) {
    const code = createdCode || generateRoomCode();
    const chosenMap = overrideMap ?? selectedMap;
    const size =
      mode === "team"
        ? `&size=${teamSize}`
        : mode === "squads"
          ? `&size=${squadSize}&diff=${difficulty}`
          : "";
    router.push(`/jogo?room=${code}&create=1&mode=${mode}${size}&map=${chosenMap}`);
  }

  function handleCreateClick() {
    if (!profile.nickname.trim()) {
      setPendingAction("create");
      setNicknameOpen(true);
      return;
    }
    launchCreatedRoom();
  }

  function handleJoinRoom(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.length < 4) {
      setJoinError("Introduz um código de sala válido (mínimo 4 caracteres).");
      return;
    }
    setJoinError("");
    if (!profile.nickname.trim()) {
      setPendingAction({ joinCode: cleaned });
      setNicknameOpen(true);
      return;
    }
    router.push(`/jogo?room=${cleaned}`);
  }

  function handleNicknameSaved(savedName: string, savedTeam: Team) {
    profile.updateNicknameAndTeam(savedName, savedTeam);
    if (pendingAction === "create") {
      setPendingAction(null);
      launchCreatedRoom();
    } else if (pendingAction && typeof pendingAction === "object") {
      const code = pendingAction.joinCode;
      setPendingAction(null);
      router.push(`/jogo?room=${code}`);
    }
  }

  return (
    <div className="studio-backdrop relative flex min-h-screen flex-col justify-between overflow-x-hidden text-candongueiro-white">
      <StudioTopBar
        active="salas"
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

      <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#7CC4FF]">
              Multijogador Privado
            </p>
            <h1 className="font-display text-4xl italic leading-none tracking-wide text-candongueiro-white sm:text-5xl">
              SALAS &amp; CONVITES
            </h1>
          </div>
          <Link
            href="/"
            className="rounded-full bg-[#DCEBFF] px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-[#05163B] shadow hover:bg-white"
          >
            ← Voltar ao Lobby
          </Link>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          {/* Coluna Esquerda: Criar Sala Privada */}
          <section className="space-y-5 rounded-3xl bg-[#041338]/75 p-5 shadow-2xl backdrop-blur-md sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-2xl italic text-accent-yellow">CRIAR SALA</h2>
                <p className="text-xs font-semibold text-white/75">
                  Escolhe o mapa, o modo e envia o link aos teus amigos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMap(pickRandomLobbyMap())}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-extrabold uppercase tracking-wider text-accent-yellow hover:bg-white/20"
              >
                <ShuffleIcon className="h-3.5 w-3.5" />
                Sortear Mapa
              </button>
            </div>

            {/* Mapas */}
            <div>
              <span className="text-xs font-extrabold uppercase tracking-widest text-white/70">Mapa do Bairro</span>
              <div className="mt-2 grid max-h-56 grid-cols-3 gap-2.5 overflow-y-auto pr-1">
                {LOBBY_MAP_CARDS.map((card) => {
                  const active = selectedMap === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setSelectedMap(card.id)}
                      className={`flex flex-col rounded-2xl p-2 text-left transition ${
                        active
                          ? "bg-[#DCEBFF] text-[#05163B] ring-3 ring-accent-yellow"
                          : "game-tile text-candongueiro-white"
                      }`}
                    >
                      <MapIllustration id={card.id} className="h-14 w-full" />
                      <span className="mt-1.5 truncate font-display text-xs italic">{card.name}</span>
                      <span className={`line-clamp-1 text-[10px] font-semibold ${active ? "text-[#05163B]/75" : "text-white/75"}`}>
                        {card.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Modo */}
            <div className="space-y-2.5">
              <span className="text-xs font-extrabold uppercase tracking-widest text-white/70">Modo de Jogo</span>
              <div className="grid grid-cols-3 gap-2">
                {PLAYABLE_MODES.map((m) => {
                  const active = mode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMode(m)}
                      className={`rounded-xl px-3 py-2.5 text-xs font-extrabold uppercase tracking-wide transition ${
                        active
                          ? "bg-[#FFD100] text-[#05163B] shadow"
                          : "bg-white/10 text-candongueiro-white hover:bg-white/20"
                      }`}
                    >
                      {MODE_SHORT[m]}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs font-semibold text-white/70">{MODE_HELP[mode]}</p>

              {mode === "team" && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#020B24]/60 px-3.5 py-2.5">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-white/75">
                    Jogadores por equipa
                  </span>
                  <div className="flex gap-1.5">
                    {range(TEAM_SIZE_MIN, TEAM_SIZE_MAX).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setTeamSize(n)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-extrabold ${
                          teamSize === n ? "bg-[#DCEBFF] text-[#05163B]" : "bg-white/10 text-white"
                        }`}
                      >
                        {n}v{n}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {mode === "squads" && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#020B24]/60 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-extrabold uppercase text-white/75">Bots:</span>
                    {range(SQUAD_SIZE_MIN, SQUAD_SIZE_MAX).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setSquadSize(n)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-extrabold ${
                          squadSize === n ? "bg-[#DCEBFF] text-[#05163B]" : "bg-white/10 text-white"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {BOT_DIFFICULTIES.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDifficulty(d)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-extrabold uppercase ${
                          difficulty === d ? "bg-accent-yellow text-[#05163B]" : "bg-white/10 text-white"
                        }`}
                      >
                        {BOT_DIFFICULTY_LABEL[d]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Código da Sala + WhatsApp */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#020B24]/65 p-4">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-widest text-white/65">
                  Código desta sala
                </p>
                <div className="mt-0.5 flex items-center gap-2.5">
                  <span className="font-display text-3xl tracking-widest text-accent-yellow">
                    {createdCode || "------"}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(createdCode)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold text-white hover:bg-white/25"
                  >
                    <CopyIcon className="h-3.5 w-3.5" />
                    {copied ? "Copiado!" : "Copiar"}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleWhatsAppInvite(createdCode)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-extrabold uppercase tracking-wide text-white shadow transition hover:bg-emerald-500"
              >
                <WhatsAppIcon className="h-5 w-5" />
                WhatsApp
              </button>
            </div>

            <button
              type="button"
              onClick={handleCreateClick}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-[#FFD100] px-6 py-4 font-display text-xl italic tracking-wider text-[#05163B] shadow-xl transition hover:bg-[#ffe033]"
            >
              <PlayIcon className="h-6 w-6" />
              CRIAR E ENTRAR NA SALA
            </button>
          </section>

          {/* Coluna Direita: Entrar com Código + Convidar Amigos */}
          <div className="space-y-6">
            <section className="rounded-3xl bg-[#041338]/75 p-5 shadow-2xl backdrop-blur-md sm:p-6">
              <h2 className="font-display text-2xl italic text-candongueiro-white">ENTRAR COM CÓDIGO</h2>
              <p className="mt-1 text-xs font-semibold text-white/75">
                Recebeste um código pelo WhatsApp? Cola aqui para ir direto para a fila.
              </p>

              <form onSubmit={handleJoinRoom} className="mt-4 space-y-3">
                <input
                  type="text"
                  maxLength={8}
                  placeholder="EX: K9M2P4"
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase());
                    if (joinError) setJoinError("");
                  }}
                  aria-label="Código da sala para entrar"
                  className="w-full rounded-2xl bg-[#020B24]/80 px-4 py-3.5 text-center font-display text-3xl tracking-widest text-accent-yellow uppercase placeholder:text-white/25 focus:outline-none focus:ring-2 focus:ring-accent-yellow"
                />
                {joinError && <p className="text-xs font-bold text-accent-red">{joinError}</p>}
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#DCEBFF] px-5 py-3.5 font-display text-lg italic tracking-wider text-[#05163B] shadow transition hover:bg-white"
                >
                  <PlayIcon className="h-5 w-5" />
                  ENTRAR NA SALA
                </button>
              </form>
            </section>

            <section className="rounded-3xl bg-[#041338]/75 p-5 shadow-2xl backdrop-blur-md sm:p-6">
              <h2 className="font-display text-xl italic text-candongueiro-white">CONVIDAR AMIGOS</h2>
              <p className="mt-0.5 text-xs font-semibold text-white/70">
                Manda um convite direto para a sala {createdCode || "..."}.
              </p>
              <div className="mt-3">
                {profile.player && createdCode ? (
                  <FriendsPanel room={{ code: createdCode }} />
                ) : (
                  <p className="rounded-xl bg-white/5 p-3 text-xs font-semibold text-white/70">
                    Liga o servidor da API para convidar amigos online diretamente por aqui.
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>
      </main>

      <StudioBottomBar
        left={<span className="text-white/75">Salas privadas · Partilha o código por WhatsApp</span>}
        right={
          <Link href="/" className="text-accent-yellow hover:underline">
            Voltar ao Lobby
          </Link>
        }
      />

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
