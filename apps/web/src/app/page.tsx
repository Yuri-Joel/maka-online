"use client";

import type { Team } from "@maka/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  FistIcon,
  PlayIcon,
  UsersIcon,
  WaterDropIcon,
} from "@/components/icons/MakaIcons";
import { LobbyModal } from "@/components/ui/LobbyModal";
import { NicknameModal } from "@/components/ui/NicknameModal";
import { TEAM_META, getStoredSession } from "@/lib/playerSession";

export default function HomePage() {
  const router = useRouter();
  const [nickname, setNickname] = useState("");
  const [team, setTeam] = useState<Team>("blue");
  const [nicknameOpen, setNicknameOpen] = useState(false);
  const [lobbyOpen, setLobbyOpen] = useState(false);
  const [pendingLobbyAfterNickname, setPendingLobbyAfterNickname] =
    useState(false);

  useEffect(() => {
    const session = getStoredSession();
    setNickname(session.nickname);
    setTeam(session.team);
  }, []);

  /** JOGAR AGORA: entrada rápida numa sala aberta de todos contra todos (o lobby serve para salas privadas). */
  function handlePlayClick() {
    if (!nickname) {
      setPendingLobbyAfterNickname(true);
      setNicknameOpen(true);
      return;
    }
    router.push("/jogo?quick=1");
  }

  function handleNicknameSaved(savedName: string, savedTeam: Team) {
    setNickname(savedName);
    setTeam(savedTeam);
    if (pendingLobbyAfterNickname) {
      setPendingLobbyAfterNickname(false);
      setLobbyOpen(true);
    }
  }

  const teamInfo = TEAM_META[team];

  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-candongueiro-navy">
      {/* Faixa superior estilo Candongueiro */}
      <div className="candongueiro-stripe h-4 w-full shrink-0" />

      {/* Fundo decorativo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,#0057B8_0%,transparent_55%)] opacity-55"
      />

      <div className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-5 py-10">
        {/* Badge Fase 1 */}
        <div className="inline-flex items-center gap-2 rounded-full border-2 border-accent-yellow bg-candongueiro-blue-dark px-4 py-1 text-sm font-extrabold uppercase tracking-widest text-accent-yellow shadow-md">
          <WaterDropIcon className="h-4 w-4" />
          Fase 1 • Fila da Água
        </div>

        {/* Título Principal */}
        <h1 className="mt-4 text-center font-display text-5xl leading-none tracking-wide text-candongueiro-white drop-shadow-[0_4px_0_#004494] sm:text-7xl">
          MAKA <span className="text-accent-yellow">ONLINE</span>
        </h1>
        <p className="mt-3 max-w-md text-center text-xl font-semibold text-text-muted">
          Entra na fila da água, junta os teus amigos pelo WhatsApp e defende o
          teu lugar!
        </p>

        {/* Cartão de Perfil Rápido */}
        <div className="mt-7 flex w-full max-w-md items-center justify-between gap-3 rounded-2xl border-3 border-candongueiro-blue bg-surface-card px-4 py-3 shadow-lg">
          <div className="flex items-center gap-3">
            <span
              className="h-5 w-5 rounded-full border-2 border-white"
              style={{ backgroundColor: teamInfo.primaryColor }}
            />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-text-muted">
                Jogador Convidado
              </p>
              <p className="text-lg font-extrabold text-candongueiro-white">
                {nickname || "Sem nome definido"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => {
              setPendingLobbyAfterNickname(false);
              setNicknameOpen(true);
            }}
            className="rounded-xl border-2 border-white/25 bg-white/10 px-3.5 py-1.5 text-sm font-extrabold uppercase tracking-wider text-candongueiro-white transition hover:bg-white/20"
          >
            {nickname ? "Alterar" : "Definir Nome"}
          </button>
          <Link
            href="/lutador"
            className="rounded-xl border-2 border-accent-yellow bg-accent-yellow/10 px-3.5 py-1.5 text-sm font-extrabold uppercase tracking-wider text-accent-yellow transition hover:bg-accent-yellow/20"
          >
            Lutador
          </Link>
          </div>
        </div>

        {/* Botões Principais */}
        <div className="mt-6 flex w-full max-w-md flex-col gap-3.5">
          <button
            type="button"
            onClick={handlePlayClick}
            className="flex w-full items-center justify-center gap-3 rounded-2xl border-b-6 border-accent-yellow-dark bg-accent-yellow px-6 py-4 font-display text-2xl tracking-wide text-text-dark shadow-xl transition hover:brightness-105 active:translate-y-1 active:border-b-0"
          >
            <PlayIcon className="h-7 w-7" />
            JOGAR AGORA
          </button>

          <button
            type="button"
            onClick={() => {
              if (!nickname) {
                setPendingLobbyAfterNickname(true);
                setNicknameOpen(true);
              } else {
                setLobbyOpen(true);
              }
            }}
            className="flex w-full items-center justify-center gap-3 rounded-2xl border-b-6 border-candongueiro-blue-dark bg-candongueiro-blue px-6 py-3.5 font-display text-xl tracking-wide text-candongueiro-white shadow-lg transition hover:brightness-110 active:translate-y-1 active:border-b-0"
          >
            <UsersIcon className="h-6 w-6" />
            LOBBY &amp; CÓDIGO DE SALA
          </button>

          <Link
            href="/amigos"
            className="flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-white/25 bg-white/5 px-6 py-3 font-display text-lg tracking-wide text-candongueiro-white transition hover:bg-white/10"
          >
            <UsersIcon className="h-5 w-5" />
            AMIGOS
          </Link>

          <Link
            href="/rankings"
            className="flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-white/25 bg-white/5 px-6 py-3 font-display text-lg tracking-wide text-candongueiro-white transition hover:bg-white/10"
          >
            RANKINGS
          </Link>
        </div>

        {/* Resumo de Controlos */}
        <div className="mt-8 grid w-full max-w-md grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl border-2 border-white/15 bg-surface-card/80 p-3.5">
            <p className="font-extrabold uppercase tracking-wider text-accent-yellow">
              PC (Teclado)
            </p>
            <p className="mt-1 font-semibold text-text-muted">
              Mover: <span className="text-candongueiro-white">W A S D</span>
            </p>
            <p className="font-semibold text-text-muted">
              Soco: <span className="text-candongueiro-white">Tecla J</span>
            </p>
          </div>
          <div className="rounded-xl border-2 border-white/15 bg-surface-card/80 p-3.5">
            <p className="flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-accent-red">
              <FistIcon className="h-4 w-4" />
              Telemóvel
            </p>
            <p className="mt-1 font-semibold text-text-muted">
              Joystick virtual + Botão Soco
            </p>
            <p className="font-semibold text-text-muted">Modo paisagem</p>
          </div>
        </div>
      </div>

      <Link
        href="/desenvolvedores"
        className="relative z-10 mb-3 self-center text-sm font-bold uppercase tracking-wider text-text-muted underline-offset-4 hover:text-candongueiro-white hover:underline"
      >
        Desenvolvedores
      </Link>

      {/* Faixa inferior estilo Candongueiro */}
      <div className="candongueiro-stripe h-4 w-full shrink-0" />

      <NicknameModal
        open={nicknameOpen}
        onOpenChange={setNicknameOpen}
        initialNickname={nickname}
        initialTeam={team}
        onSaved={handleNicknameSaved}
      />

      <LobbyModal
        open={lobbyOpen}
        onOpenChange={setLobbyOpen}
        nickname={nickname}
      />
    </main>
  );
}
