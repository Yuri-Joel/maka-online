"use client";

import { ITEMS } from "@maka/shared";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { AvatarAnim, AvatarLook } from "@/components/game/avatar/Avatar";
import { CheckIcon, LockIcon, ShirtIcon, ShuffleIcon } from "@/components/icons/MakaIcons";
import { StudioBottomBar } from "@/components/studio/StudioBottomBar";
import { StudioTopBar } from "@/components/studio/StudioTopBar";
import { NicknameModal } from "@/components/ui/NicknameModal";
import {
  AVATAR_PRESETS,
  saveStoredAvatarPresetId,
  type AvatarPreset,
} from "@/lib/avatarCatalog";
import { avatarLookFromConfig } from "@/lib/avatarLook";
import { TEAM_META } from "@/lib/playerSession";
import { useStudioProfile } from "@/lib/useStudioProfile";

const StudioBackdrop3D = dynamic(() => import("@/components/studio/StudioBackdrop3D"), {
  ssr: false,
});

type FilterId = "all" | "male" | "female" | "unlocked";

const POSES: readonly { id: AvatarAnim; label: string }[] = [
  { id: "idle", label: "Parado" },
  { id: "punch_l", label: "Soco" },
  { id: "hook", label: "Pontapé" },
  { id: "grab", label: "Morote" },
  { id: "talk", label: "Falar" },
  { id: "dance", label: "Dançar" },
  { id: "celebrate", label: "Festejar" },
];

const RARITY_BADGE: Record<AvatarPreset["rarity"], { label: string; cls: string }> = {
  comum: { label: "Comum", cls: "bg-sky-500/25 text-sky-200 border-sky-400/40" },
  raro: { label: "Raro", cls: "bg-purple-500/30 text-purple-200 border-purple-400/50" },
  epico: { label: "Épico", cls: "bg-accent-yellow/25 text-accent-yellow border-accent-yellow/60" },
};

function pickRandomUnlockedPreset(level: number, currentId: string): AvatarPreset {
  const pool = AVATAR_PRESETS.filter((p) => p.unlockLevel <= level && p.id !== currentId);
  const candidates = pool.length ? pool : AVATAR_PRESETS.filter((p) => p.unlockLevel <= level);
  return candidates[Math.floor(Math.random() * candidates.length)] ?? AVATAR_PRESETS[0]!;
}

export function AvatarSelectView() {
  const profile = useStudioProfile();

  const [focusedId, setFocusedId] = useState<string>(AVATAR_PRESETS[0]!.id);
  const [filter, setFilter] = useState<FilterId>("all");
  const [previewAnim, setPreviewAnim] = useState<AvatarAnim>("idle");
  const [actionId, setActionId] = useState(0);
  const [nicknameOpen, setNicknameOpen] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Sincroniza foco inicial com o avatar guardado do jogador
  useEffect(() => {
    if (!profile.selectedPresetId) return;
    let alive = true;
    Promise.resolve().then(() => {
      if (alive) setFocusedId(profile.selectedPresetId!);
    });
    return () => {
      alive = false;
    };
  }, [profile.selectedPresetId]);

  const activePreset = useMemo(
    () => AVATAR_PRESETS.find((p) => p.id === focusedId) ?? AVATAR_PRESETS[0]!,
    [focusedId],
  );

  const previewLook = useMemo<AvatarLook>(
    () => avatarLookFromConfig(activePreset.config, TEAM_META[profile.team].primaryColor, activePreset),
    [activePreset, profile.team],
  );

  const triggerPose = useCallback((anim: AvatarAnim) => {
    setPreviewAnim(anim);
    setActionId((n) => n + 1);
  }, []);

  const handleSelectCard = useCallback(
    (preset: AvatarPreset) => {
      setFocusedId(preset.id);
      setToast(null);
      triggerPose("talk");
    },
    [triggerPose],
  );

  const handleRandom = useCallback(() => {
    const pick = pickRandomUnlockedPreset(profile.level, activePreset.id);
    handleSelectCard(pick);
  }, [activePreset.id, handleSelectCard, profile.level]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey) {
        handleRandom();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRandom]);

  async function handleEquip() {
    if (activePreset.unlockLevel > profile.level) {
      setToast({ ok: false, text: `Precisas do Nível ${activePreset.unlockLevel} para equipar ${activePreset.name}.` });
      return;
    }

    saveStoredAvatarPresetId(activePreset.id);
    profile.setSelectedPresetId(activePreset.id);
    profile.setAvatarCfg(activePreset.config);

    const res = await profile.saveFighter(undefined, activePreset.config);
    if (res.ok) {
      triggerPose("celebrate");
      setToast({ ok: true, text: `${activePreset.name} equipado! Vais entrar assim na próxima partida.` });
    } else if (res.reason === "offline") {
      triggerPose("celebrate");
      setToast({ ok: true, text: `${activePreset.name} selecionado localmente (servidor desligado).` });
    } else {
      setToast({ ok: false, text: res.message });
    }
  }

  const visiblePresets = useMemo(() => {
    return AVATAR_PRESETS.filter((p) => {
      if (filter === "male") return p.gender === "male";
      if (filter === "female") return p.gender === "female";
      if (filter === "unlocked") return p.unlockLevel <= profile.level;
      return true;
    });
  }, [filter, profile.level]);

  const isLocked = activePreset.unlockLevel > profile.level;
  const isEquipped = profile.selectedPreset?.id === activePreset.id && !profile.isDirty;
  const rarity = RARITY_BADGE[activePreset.rarity];

  return (
    <div className="studio-backdrop-left relative flex min-h-screen flex-col justify-between overflow-x-hidden text-candongueiro-white">
      {/* Palco 3D à esquerda segurando o item assinatura do avatar */}
      <StudioBackdrop3D
        look={previewLook}
        previewAnim={previewAnim}
        actionId={actionId}
        stageSide="left"
        weapon={activePreset.signatureWeapon}
        backItem={activePreset.backItem ?? null}
      />

      <StudioTopBar
        active="avatares"
        level={profile.level}
        xp={profile.xp}
        nickname={profile.nickname}
        team={profile.team}
        portrait={profile.selectedPreset?.portrait ?? activePreset.portrait}
        lockerDirty={profile.isDirty}
        onOpenNickname={() => setNicknameOpen(true)}
      />

      <main className="pointer-events-none relative z-10 mx-auto grid w-full max-w-[1440px] flex-1 items-end gap-6 px-4 py-4 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
        {/* Esquerda inferior: Bio flutuante junto ao boneco 3D */}
        <section className="pointer-events-auto mt-48 self-end pb-2 sm:mt-56 lg:mt-0 lg:pb-6">
          <div className="max-w-md rounded-2xl bg-[#041236]/80 p-3.5 shadow-2xl backdrop-blur-md">
            <div className="flex items-center gap-3">
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 border-accent-yellow bg-[#0b2766]">
                <Image
                  src={activePreset.portrait}
                  alt={activePreset.name}
                  fill
                  unoptimized
                  sizes="56px"
                  className="object-cover object-top"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-[#0057B8] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    {activePreset.bairro}
                  </span>
                  <span className="rounded bg-white/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-sky-100">
                    {activePreset.ageGroup === "adolescente"
                      ? "Adolescente"
                      : activePreset.gender === "female"
                        ? "Adulta"
                        : "Adulto"}
                  </span>
                  <span className={`rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${rarity.cls}`}>
                    {rarity.label}
                  </span>
                </div>
                <h2 className="mt-1 truncate font-display text-2xl italic leading-none text-candongueiro-white">
                  {activePreset.name} · <span className="text-accent-yellow">{activePreset.title}</span>
                </h2>
              </div>
            </div>
            <p className="mt-2.5 text-xs font-semibold leading-relaxed text-white/85">{activePreset.bio}</p>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px] font-extrabold">
              <span className="text-[#7CC4FF]">
                Item de marca: <strong className="text-white">{ITEMS[activePreset.signatureWeapon].label}</strong>
              </span>
              <span className="text-white/75">Desbloqueio: NV {activePreset.unlockLevel}</span>
            </div>
          </div>
        </section>

        {/* Direita: Grelha aberta de escolha de Avatares */}
        <section className="pointer-events-auto space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#7CC4FF]">
                Meliantes &amp; Bravas do Bairro
              </p>
              <h1 className="font-display text-4xl italic leading-none tracking-wide text-candongueiro-white drop-shadow sm:text-5xl">
                ESCOLHER AVATAR
              </h1>
            </div>
            <Link
              href="/balneario"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#DCEBFF] px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-[#05163B] shadow hover:bg-white"
            >
              <ShirtIcon className="h-3.5 w-3.5" />
              Personalizar Peças
            </Link>
          </div>

          {/* Filtros */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `Todos (${AVATAR_PRESETS.length})` },
                { id: "male", label: "Rapazes" },
                { id: "female", label: "Raparigas" },
                { id: "unlocked", label: "Desbloqueados" },
              ] as const
            ).map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(f.id)}
                  className={`rounded-full px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider transition ${
                    active
                      ? "bg-[#DCEBFF] text-[#05163B] shadow"
                      : "bg-[#041236]/65 text-white/85 hover:bg-white/15 hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Grelha de Cards de Retrato */}
          <div className="studio-scroll grid max-h-[410px] grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-4">
            {visiblePresets.map((preset) => {
              const selected = activePreset.id === preset.id;
              const equipped = profile.selectedPreset?.id === preset.id && !profile.isDirty;
              const locked = preset.unlockLevel > profile.level;

              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectCard(preset)}
                  aria-pressed={selected}
                  className={`group relative aspect-[4/5] overflow-hidden rounded-2xl bg-[#0b2766] text-left transition ${
                    selected
                      ? "scale-[1.02] ring-3 ring-accent-yellow shadow-[0_0_24px_rgba(255,209,0,0.45)]"
                      : "ring-1 ring-white/20 hover:scale-[1.02] hover:ring-2 hover:ring-white/80"
                  }`}
                >
                  <Image
                    src={preset.portrait}
                    alt={`${preset.name} — ${preset.title}`}
                    fill
                    unoptimized
                    sizes="(max-width: 640px) 46vw, 180px"
                    className={`object-cover object-top transition duration-300 group-hover:scale-105 ${
                      locked ? "grayscale-[55%] brightness-75" : ""
                    }`}
                  />

                  {/* Gradiente inferior para legibilidade */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#020B24]/95 via-[#020B24]/55 to-transparent"
                  />

                  {/* Bairro no canto superior esquerdo */}
                  <span className="absolute left-2 top-2 rounded bg-[#020B24]/75 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#8AC4FF] backdrop-blur-xs">
                    {preset.bairro}
                  </span>

                  {/* Badge de equipado */}
                  {equipped && (
                    <span className="absolute right-2 top-2 flex items-center gap-0.5 rounded-full bg-accent-yellow px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#05163B] shadow">
                      <CheckIcon className="h-3 w-3" />
                      Equipado
                    </span>
                  )}

                  {/* Cadeado por nível */}
                  {locked && (
                    <span className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 bg-[#020B24]/55 backdrop-blur-[1px]">
                      <LockIcon className="h-6 w-6 text-accent-yellow" />
                      <span className="rounded-full bg-[#020B24]/85 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-white">
                        Nível {preset.unlockLevel}
                      </span>
                    </span>
                  )}

                  {/* Nome e título em baixo */}
                  <div className="absolute inset-x-2.5 bottom-2">
                    <p className="truncate font-display text-base italic leading-tight text-white drop-shadow">
                      {preset.name}
                    </p>
                    <p className="truncate text-[10px] font-bold uppercase tracking-wider text-accent-yellow">
                      {preset.title}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Barra de ações */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleEquip}
              disabled={profile.saving || isLocked}
              className="flex-1 rounded-2xl bg-[#FFD100] px-6 py-3.5 font-display text-lg italic tracking-wider text-[#05163B] shadow-[0_8px_24px_rgba(255,209,0,0.3)] transition hover:bg-[#ffe033] disabled:cursor-not-allowed disabled:opacity-55 sm:flex-none sm:min-w-[240px]"
            >
              {profile.saving
                ? "A GUARDAR..."
                : isLocked
                  ? `DESBLOQUEIA NO NÍVEL ${activePreset.unlockLevel}`
                  : isEquipped
                    ? "AVATAR EQUIPADO ✓"
                    : `EQUIPAR ${activePreset.name.toUpperCase()}`}
            </button>

            <button
              type="button"
              onClick={handleRandom}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#041236]/80 px-4 py-3.5 text-xs font-extrabold uppercase tracking-wider text-candongueiro-white backdrop-blur-md transition hover:bg-[#082261]"
            >
              <ShuffleIcon className="h-4 w-4 text-accent-yellow" />
              Ao Calhas
            </button>

            <Link
              href="/"
              className="rounded-2xl bg-[#DCEBFF] px-5 py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#05163B] shadow transition hover:bg-white"
            >
              Ir Jogar
            </Link>
          </div>

          {toast && (
            <p
              aria-live="polite"
              className={`rounded-xl px-3.5 py-2 text-xs font-bold backdrop-blur-md ${
                toast.ok ? "bg-emerald-500/20 text-emerald-200" : "bg-accent-red/25 text-rose-200"
              }`}
            >
              {toast.text}
            </p>
          )}
        </section>
      </main>

      <StudioBottomBar
        left={
          <>
            <span className="text-white/75">Arrastar à esquerda: Rodar 3D</span>
            <span className="text-white/30">|</span>
            <button type="button" onClick={handleRandom} className="flex items-center gap-1 text-white/90 hover:text-accent-yellow">
              <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px]">R</span>
              <span>Aleatório</span>
            </button>
            <span className="hidden text-white/30 sm:inline">|</span>
            <div className="hidden items-center gap-1 sm:flex">
              {(["blue", "red"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => profile.updateTeam(t)}
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 transition ${
                    profile.team === t ? "bg-white/20 text-white" : "text-white/65 hover:text-white"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: TEAM_META[t].primaryColor }} />
                  {t === "blue" ? "Azul" : "Vermelho"}
                </button>
              ))}
            </div>
          </>
        }
        right={
          <div className="flex items-center gap-1">
            {POSES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => triggerPose(p.id)}
                className={`rounded-full px-2 py-0.5 transition ${
                  previewAnim === p.id ? "bg-candongueiro-blue text-white" : "text-white/70 hover:text-white"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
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
