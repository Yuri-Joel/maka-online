"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import {
  CloseIcon,
  CopyIcon,
  PlayIcon,
  WhatsAppIcon,
} from "@/components/icons/MakaIcons";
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
} from "@maka/shared";
import { FriendsPanel } from "@/components/social/FriendsPanel";
import { MapPicker } from "@/components/ui/MapPicker";
import { pickRandomLobbyMap } from "@/lib/mapsRegistry";
import { generateRoomCode } from "@/lib/playerSession";

const MODE_SHORT: Record<GameMode, string> = { team: "Equipas", ffa: "Todos contra todos (grupos)", squads: "Até 4 jogadores + bots", crews: "Grupo contra grupo" };
const MODE_HELP: Record<GameMode, string> = {
  team: `Vermelho contra azul. Começa ao fim de 60 s; com menos de ${TEAM_MIN_PLAYERS} por equipa, passa a todos contra todos.`,
  ffa: "Até 12. Quem é do mesmo grupo luta do mesmo lado; o resto é rival. Ganha o lado com mais KOs em 5 minutos.",
  squads: "Até 4 jogadores, cada um com o seu esquadrão de bots, todos contra todos. Teclas 1, 2 e 3 dão ordens. Se ninguém vier em 30 s, entra um líder bot.",
  crews: "Modo amigos: cada um joga pelo seu grupo (escolhe-o em Grupos). Começa com pelo menos 2 grupos de 2 jogadores; os grupos podem ser desiguais. Ganha o grupo com mais KOs.",
};
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

interface LobbyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nickname: string;
  initialTab?: "create" | "join";
  initialMode?: GameMode;
  initialMap?: MapId;
}

export function LobbyModal({
  open,
  onOpenChange,
  nickname,
  initialTab = "create",
  initialMode,
  initialMap,
}: LobbyModalProps) {
  const router = useRouter();
  const [tab, setTab] = useState<"create" | "join">(initialTab);
  const [createdCode, setCreatedCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [mode, setMode] = useState<GameMode>("ffa");
  const [teamSize, setTeamSize] = useState(TEAM_SIZE_DEFAULT);
  const [squadSize, setSquadSize] = useState(SQUAD_SIZE_DEFAULT);
  const [difficulty, setDifficulty] = useState<BotDifficulty>("normal");
  const [selectedMap, setSelectedMap] = useState<MapId>("bairro");

  useEffect(() => {
    if (!open) return;
    let alive = true;
    Promise.resolve().then(() => {
      if (!alive) return;
      setTab(initialTab);
      setCreatedCode((prev) => prev || generateRoomCode());
      if (initialMode) setMode(initialMode);
      if (initialMap) setSelectedMap(initialMap);
      setCopied(false);
      setJoinError("");
    });
    return () => {
      alive = false;
    };
  }, [open, initialTab, initialMode, initialMap]);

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
    if (typeof navigator === "undefined") return;
    navigator.clipboard?.writeText(getInviteUrl(code));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleWhatsAppInvite(code: string) {
    const url = getInviteUrl(code);
    const text = `Bora na Fila da Água do Maka Online! Entra na minha sala com o código *${code}*: ${url}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  function handleEnterCreatedRoom(overrideMap?: MapId) {
    onOpenChange(false);
    const chosenMap = overrideMap ?? selectedMap;
    const size = mode === "team" ? `&size=${teamSize}` : mode === "squads" ? `&size=${squadSize}&diff=${difficulty}` : "";
    router.push(`/jogo?room=${createdCode}&create=1&mode=${mode}${size}&map=${chosenMap}`);
  }

  function handleJoinRoom(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.length < 4) {
      setJoinError("Introduz um código de sala válido (mínimo 4 caracteres).");
      return;
    }
    onOpenChange(false);
    router.push(`/jogo?room=${cleaned}`);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl border-4 border-candongueiro-white bg-surface-card p-6 shadow-2xl focus:outline-none max-h-[92vh] overflow-y-auto">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="font-display text-2xl tracking-wide text-candongueiro-white">
                LOBBY DA FILA
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-base font-medium text-text-muted">
                A jogar como{" "}
                <span className="font-bold text-accent-yellow">
                  {nickname || "Convidado"}
                </span>
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Fechar"
              className="rounded-lg border-2 border-white/20 p-1.5 text-candongueiro-white hover:bg-white/10"
            >
              <CloseIcon className="h-5 w-5" />
            </Dialog.Close>
          </div>

          <Tabs.Root
            value={tab}
            onValueChange={(v) => setTab(v as "create" | "join")}
            className="mt-5"
          >
            <Tabs.List className="grid grid-cols-2 gap-2 rounded-xl bg-candongueiro-navy p-1.5">
              <Tabs.Trigger
                value="create"
                className="rounded-lg py-2.5 text-base font-extrabold uppercase tracking-wider text-text-muted transition data-[state=active]:bg-candongueiro-blue data-[state=active]:text-candongueiro-white"
              >
                Criar Sala
              </Tabs.Trigger>
              <Tabs.Trigger
                value="join"
                className="rounded-lg py-2.5 text-base font-extrabold uppercase tracking-wider text-text-muted transition data-[state=active]:bg-candongueiro-blue data-[state=active]:text-candongueiro-white"
              >
                Entrar com Código
              </Tabs.Trigger>
            </Tabs.List>

            <Tabs.Content value="create" className="mt-5 space-y-4">
              <MapPicker
                value={selectedMap}
                onChange={setSelectedMap}
                onQuickPlay={() => handleEnterCreatedRoom(pickRandomLobbyMap())}
              />

              {/* modo de jogo da sala (só conta para quem a cria) */}
              <fieldset className="space-y-2">
                <legend className="text-xs font-bold uppercase tracking-widest text-text-muted">Modo de jogo</legend>
                <div className="grid grid-cols-3 gap-2">
                  {PLAYABLE_MODES.map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={mode === m}
                      onClick={() => setMode(m)}
                      className={`rounded-xl border-2 px-2 py-2 text-xs font-extrabold uppercase leading-tight tracking-wide transition ${
                        mode === m ? "border-accent-yellow bg-accent-yellow text-text-dark" : "border-white/15 bg-candongueiro-navy text-candongueiro-white hover:border-white/40"
                      }`}
                    >
                      {MODE_SHORT[m]}
                    </button>
                  ))}
                </div>
                <p className="text-xs font-semibold text-text-muted">{MODE_HELP[mode]}</p>
                {mode === "team" && (
                  <label className="flex items-center justify-between gap-3 text-sm font-bold text-candongueiro-white">
                    Jogadores por equipa
                    <select
                      value={teamSize}
                      onChange={(e) => setTeamSize(Number(e.target.value))}
                      className="rounded-lg border-2 border-white/20 bg-candongueiro-navy px-2 py-1"
                    >
                      {range(TEAM_SIZE_MIN, TEAM_SIZE_MAX).map((n) => (
                        <option key={n} value={n}>
                          {n} contra {n}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {mode === "squads" && (
                  <div className="flex flex-wrap gap-3">
                    <label className="flex items-center gap-2 text-sm font-bold text-candongueiro-white">
                      Bots por jogador
                      <select
                        value={squadSize}
                        onChange={(e) => setSquadSize(Number(e.target.value))}
                        className="rounded-lg border-2 border-white/20 bg-candongueiro-navy px-2 py-1"
                      >
                        {range(SQUAD_SIZE_MIN, SQUAD_SIZE_MAX).map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-2 text-sm font-bold text-candongueiro-white">
                      Bots
                      <select
                        value={difficulty}
                        onChange={(e) => setDifficulty(e.target.value as BotDifficulty)}
                        className="rounded-lg border-2 border-white/20 bg-candongueiro-navy px-2 py-1"
                      >
                        {BOT_DIFFICULTIES.map((d) => (
                          <option key={d} value={d}>
                            {BOT_DIFFICULTY_LABEL[d]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
              </fieldset>

              <div className="rounded-xl border-2 border-candongueiro-blue bg-candongueiro-navy p-4 text-center">
                <span className="text-xs font-bold uppercase tracking-widest text-text-muted">
                  Código da Sala
                </span>
                <div className="mt-1 flex items-center justify-center gap-3">
                  <span className="font-display text-3xl tracking-widest text-accent-yellow">
                    {createdCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(createdCode)}
                    className="inline-flex items-center gap-1.5 rounded-lg border-2 border-white/25 bg-white/10 px-3 py-1.5 text-sm font-bold text-candongueiro-white hover:bg-white/20"
                  >
                    <CopyIcon className="h-4 w-4" />
                    {copied ? "Copiado!" : "Copiar"}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleWhatsAppInvite(createdCode)}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border-b-4 border-emerald-800 bg-emerald-600 px-5 py-3 text-lg font-extrabold uppercase tracking-wide text-white transition hover:bg-emerald-500 active:translate-y-0.5 active:border-b-0"
              >
                <WhatsAppIcon className="h-6 w-6" />
                Convidar pelo WhatsApp
              </button>

              {/* amigos: procurar por nome e convidar para esta sala */}
              <details className="rounded-xl border-2 border-white/15 bg-candongueiro-navy/60 px-4 py-2.5">
                <summary className="cursor-pointer text-sm font-extrabold uppercase tracking-wider text-candongueiro-white">
                  Convidar amigos
                </summary>
                <div className="mt-3">
                  <FriendsPanel room={{ code: createdCode }} />
                </div>
              </details>

              <button
                type="button"
                onClick={() => handleEnterCreatedRoom()}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border-b-4 border-accent-yellow-dark bg-accent-yellow px-5 py-3.5 font-display text-lg tracking-wide text-text-dark transition hover:brightness-105 active:translate-y-0.5 active:border-b-0"
              >
                <PlayIcon className="h-5 w-5" />
                ENTRAR NA FILA
              </button>
            </Tabs.Content>

            <Tabs.Content value="join" className="mt-5">
              <form onSubmit={handleJoinRoom} className="space-y-4">
                <div>
                  <label
                    htmlFor="room-code-input"
                    className="block text-sm font-bold uppercase tracking-wider text-candongueiro-white"
                  >
                    Código da Sala
                  </label>
                  <input
                    id="room-code-input"
                    type="text"
                    maxLength={8}
                    placeholder="EX: K9M2P4"
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(e.target.value.toUpperCase());
                      if (joinError) setJoinError("");
                    }}
                    className="mt-2 w-full rounded-xl border-3 border-candongueiro-blue bg-candongueiro-navy px-4 py-3 text-center font-display text-2xl tracking-widest text-accent-yellow uppercase placeholder:text-slate-500 focus:border-accent-yellow focus:outline-none"
                  />
                  {joinError && (
                    <p className="mt-1.5 text-sm font-bold text-accent-red">
                      {joinError}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl border-b-4 border-accent-red-dark bg-accent-red px-5 py-3.5 font-display text-lg tracking-wide text-white transition hover:brightness-110 active:translate-y-0.5 active:border-b-0"
                >
                  <PlayIcon className="h-5 w-5" />
                  ENTRAR NA SALA
                </button>
              </form>
            </Tabs.Content>
          </Tabs.Root>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
