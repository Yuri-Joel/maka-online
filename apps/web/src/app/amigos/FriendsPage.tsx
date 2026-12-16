"use client";

import { nicknameProblem } from "@maka/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FriendsPanel } from "@/components/social/FriendsPanel";
import { StudioBottomBar } from "@/components/studio/StudioBottomBar";
import { StudioTopBar } from "@/components/studio/StudioTopBar";
import { NicknameModal } from "@/components/ui/NicknameModal";
import { ensureGuest, getMe } from "@/lib/api";
import { getStoredSession } from "@/lib/playerSession";
import { useStudioProfile } from "@/lib/useStudioProfile";

export default function FriendsPage() {
  const profile = useStudioProfile();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [nicknameOpen, setNicknameOpen] = useState(false);

  // os amigos precisam de uma sessão: a que existe, ou um convidado novo com o nome guardado
  useEffect(() => {
    let alive = true;
    const nick = getStoredSession().nickname;
    (async () => (await getMe()) ?? (await ensureGuest(nicknameProblem(nick) ? "" : nick)))()
      .then(() => alive && setState("ready"))
      .catch(() => alive && setState("error"));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="studio-backdrop flex min-h-screen flex-col justify-between overflow-x-hidden text-candongueiro-white">
      <StudioTopBar
        active="amigos"
        level={profile.level}
        xp={profile.xp}
        nickname={profile.nickname}
        team={profile.team}
        portrait={profile.selectedPreset?.portrait}
        lockerDirty={profile.isDirty}
        onOpenNickname={() => setNicknameOpen(true)}
      />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#7CC4FF]">
              Rede Social do Bairro
            </p>
            <h1 className="font-display text-4xl italic leading-none tracking-wide text-candongueiro-white">
              AMIGOS
            </h1>
          </div>
          <Link
            href="/"
            className="rounded-full bg-[#DCEBFF] px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-[#05163B] shadow hover:bg-white"
          >
            ← Voltar ao Lobby
          </Link>
        </div>

        <div className="rounded-3xl bg-[#041338]/75 p-5 shadow-2xl backdrop-blur-md">
          {state === "ready" && <FriendsPanel />}
          {state === "loading" && <p className="font-semibold text-white/75">A carregar amigos...</p>}
          {state === "error" && (
            <p className="font-semibold text-accent-red">
              Não foi possível falar com o servidor. Tenta outra vez daqui a pouco.
            </p>
          )}
        </div>
      </main>

      <StudioBottomBar
        left={<span className="text-white/75">Adiciona amigos e convida-os para a tua sala</span>}
        right={
          <Link href="/salas" className="text-accent-yellow hover:underline">
            Criar Sala Privada
          </Link>
        }
      />

      <NicknameModal
        open={nicknameOpen}
        onOpenChange={setNicknameOpen}
        initialNickname={profile.nickname}
        initialTeam={profile.team}
        onSaved={profile.updateNicknameAndTeam}
      />
    </div>
  );
}
