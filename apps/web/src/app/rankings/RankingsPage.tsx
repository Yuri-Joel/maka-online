"use client";

import Link from "next/link";
import { useState } from "react";
import { RankingsPanel } from "@/components/rankings/RankingsPanel";
import { StudioBottomBar } from "@/components/studio/StudioBottomBar";
import { StudioTopBar } from "@/components/studio/StudioTopBar";
import { NicknameModal } from "@/components/ui/NicknameModal";
import { useStudioProfile } from "@/lib/useStudioProfile";

export default function RankingsPage() {
  const profile = useStudioProfile();
  const [nicknameOpen, setNicknameOpen] = useState(false);

  return (
    <div className="studio-backdrop flex min-h-screen flex-col justify-between overflow-x-hidden text-candongueiro-white">
      <StudioTopBar
        active="rankings"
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
              Classificação Nacional
            </p>
            <h1 className="font-display text-4xl italic leading-none tracking-wide text-candongueiro-white">
              RANKINGS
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
          <RankingsPanel />
        </div>
      </main>

      <StudioBottomBar
        left={<span className="text-white/75">Rankings semanais e gerais por província</span>}
        right={
          <Link href="/perfil" className="text-accent-yellow hover:underline">
            Escolher Província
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
