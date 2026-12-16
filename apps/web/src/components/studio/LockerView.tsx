"use client";

import {
  AVATAR_OPTIONS,
  DEFAULT_AVATAR,
  lockedParts,
  randomAvatar,
  type AvatarConfig,
  type AvatarPart,
} from "@maka/shared";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AvatarAnim } from "@/components/game/avatar/Avatar";
import {
  BookmarkIcon,
  CheckIcon,
  DotsIcon,
  FilterIcon,
  HangerIcon,
  HatIcon,
  LockIcon,
  PaletteIcon,
  PantsIcon,
  SearchIcon,
  ShirtIcon,
  ShoeIcon,
  ShuffleIcon,
  SkinIcon,
  SlidersIcon,
  SortIcon,
  TrashIcon,
  UserIcon,
} from "@/components/icons/MakaIcons";
import { ItemArtwork, type ArtworkOption, type LockerPart } from "@/components/studio/ItemArtwork";
import { StudioBottomBar } from "@/components/studio/StudioBottomBar";
import { StudioTopBar } from "@/components/studio/StudioTopBar";
import { NicknameModal } from "@/components/ui/NicknameModal";
import {
  deleteLoadoutPreset,
  getSavedLoadouts,
  saveLoadoutPreset,
  type SavedLoadout,
} from "@/lib/loadouts";
import { TEAM_META } from "@/lib/playerSession";
import { useStudioProfile } from "@/lib/useStudioProfile";

const StudioBackdrop3D = dynamic(() => import("@/components/studio/StudioBackdrop3D"), {
  ssr: false,
});

const LOCKER_PARTS: readonly { id: LockerPart; label: string; short: string; icon: ReactNode }[] = [
  { id: "body", label: "Corpo", short: "CORPO", icon: <UserIcon className="h-4 w-4" /> },
  { id: "skin", label: "Pele", short: "PELE", icon: <SkinIcon className="h-4 w-4" /> },
  { id: "shirt", label: "Camisola", short: "CAMISOLA", icon: <ShirtIcon className="h-4 w-4" /> },
  { id: "pants", label: "Calças", short: "CALÇAS", icon: <PantsIcon className="h-4 w-4" /> },
  { id: "hat", label: "Chapéu", short: "CHAPÉU", icon: <HatIcon className="h-4 w-4" /> },
  { id: "footwear", label: "Calçado", short: "CALÇADO", icon: <ShoeIcon className="h-4 w-4" /> },
];

const POSES: readonly { id: AvatarAnim; label: string }[] = [
  { id: "idle", label: "Parado" },
  { id: "punch_l", label: "Soco" },
  { id: "hook", label: "Pontapé" },
  { id: "grab", label: "Morote" },
  { id: "talk", label: "Falar" },
  { id: "dance", label: "Dançar" },
  { id: "celebrate", label: "Festejar" },
];

function getPartOption(part: AvatarPart, id: string): ArtworkOption | undefined {
  return (AVATAR_OPTIONS[part] as readonly ArtworkOption[]).find((o) => o.id === id);
}

function pickRandomUnlockedPartId(part: LockerPart, level: number): string | null {
  const ok = (AVATAR_OPTIONS[part] as readonly ArtworkOption[]).filter((o) => o.level <= level);
  if (!ok.length) return null;
  return ok[Math.floor(Math.random() * ok.length)]!.id;
}

export function LockerView() {
  const profile = useStudioProfile();

  const [view, setView] = useState<"overview" | "picker">("overview");
  const [activePart, setActivePart] = useState<LockerPart>("shirt");
  const [search, setSearch] = useState("");
  const [onlyUnlocked, setOnlyUnlocked] = useState(false);
  const [sortByLevel, setSortByLevel] = useState(false);

  const [savedLoadouts, setSavedLoadouts] = useState<SavedLoadout[]>([]);
  const [presetOpen, setPresetOpen] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [nicknameOpen, setNicknameOpen] = useState(false);

  const [previewAnim, setPreviewAnim] = useState<AvatarAnim>("idle");
  const [actionId, setActionId] = useState(0);
  const loadoutsSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    Promise.resolve().then(() => {
      if (alive) setSavedLoadouts(getSavedLoadouts());
    });
    return () => {
      alive = false;
    };
  }, []);

  const triggerPose = useCallback((anim: AvatarAnim) => {
    setPreviewAnim(anim);
    setActionId((n) => n + 1);
  }, []);

  const choosePartValue = useCallback(
    (part: LockerPart, id: string) => {
      const next = { ...profile.avatarCfg, [part]: id } as AvatarConfig;
      if (next.accent === "chapeu" && next.hat === "nenhum") {
        next.accent = "camisola";
      }
      profile.setAvatarCfg(next);
      setToast(null);
      triggerPose("talk");
    },
    [profile, triggerPose],
  );

  const randomizeCurrentOrAll = useCallback(() => {
    if (view === "picker") {
      const id = pickRandomUnlockedPartId(activePart, profile.level);
      if (id) choosePartValue(activePart, id);
    } else {
      profile.setAvatarCfg(randomAvatar(profile.level));
      setToast(null);
      triggerPose("talk");
    }
  }, [activePart, choosePartValue, profile, triggerPose, view]);

  // Atalhos de teclado: Esc volta para visão geral; R escolhe ao calhas
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Escape" && view === "picker") {
        setView("overview");
      } else if ((e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey) {
        randomizeCurrentOrAll();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [randomizeCurrentOrAll, view]);

  function openPicker(part: LockerPart) {
    setActivePart(part);
    setSearch("");
    setView("picker");
  }

  async function handleSaveFighter() {
    const res = await profile.saveFighter();
    if (res.ok) {
      setToast({ ok: true, text: "Lutador guardado! Vais aparecer assim na próxima partida." });
    } else {
      setToast({ ok: false, text: res.message });
    }
  }

  function handleSavePreset(e: React.FormEvent) {
    e.preventDefault();
    const label = presetName.trim() || `Estilo ${savedLoadouts.length + 1}`;
    const updated = saveLoadoutPreset(label, profile.avatarCfg, profile.team);
    setSavedLoadouts(updated);
    setPresetName("");
    setPresetOpen(false);
    setToast({ ok: true, text: `Conjunto "${label}" guardado!` });
  }

  function handleApplyPreset(preset: SavedLoadout) {
    profile.setAvatarCfg(preset.avatar);
    profile.updateTeam(preset.team);
    triggerPose("talk");
    setToast({ ok: true, text: `Conjunto "${preset.name}" equipado. Clica em Guardar Lutador para confirmar.` });
  }

  function handleDeletePreset(id: string) {
    setSavedLoadouts(deleteLoadoutPreset(id));
  }

  const filteredOptions = useMemo(() => {
    const list = [...(AVATAR_OPTIONS[activePart] as readonly ArtworkOption[])];
    const query = search.trim().toLowerCase();
    const matched = list.filter((item) => {
      if (onlyUnlocked && item.level > profile.level) return false;
      if (query && !item.label.toLowerCase().includes(query)) return false;
      return true;
    });
    if (sortByLevel) {
      matched.sort((a, b) => a.level - b.level);
    }
    return matched;
  }, [activePart, onlyUnlocked, profile.level, search, sortByLevel]);

  const lockedCount = lockedParts(profile.avatarCfg, profile.level).length;

  return (
    <div
      className={`${
        view === "picker" ? "studio-backdrop-left" : "studio-backdrop"
      } relative flex min-h-screen flex-col justify-between overflow-x-hidden text-candongueiro-white transition-colors duration-500`}
    >
      {/* Palco 3D em ecrã inteiro: à direita na visão geral, à esquerda no seletor de peças */}
      <StudioBackdrop3D
        look={profile.look}
        previewAnim={previewAnim}
        actionId={actionId}
        stageSide={view === "picker" ? "left" : "right"}
      />

      <StudioTopBar
        active="balneario"
        level={profile.level}
        xp={profile.xp}
        nickname={profile.nickname}
        team={profile.team}
        portrait={profile.selectedPreset?.portrait}
        lockerDirty={profile.isDirty}
        onOpenNickname={() => setNicknameOpen(true)}
      />

      {/* CONTEÚDO DO BALNEÁRIO */}
      <main className="pointer-events-none relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-center px-4 py-4 sm:px-8">
        {view === "overview" ? (
          /* ======================== VISÃO GERAL (IMAGENS 1 & 2) ======================== */
          <div className="grid items-start gap-6 lg:grid-cols-[205px_minmax(0,460px)_1fr]">
            {/* Rail Lateral Escuro Flutuante (sem bordas) */}
            <aside className="pointer-events-auto order-2 lg:order-1">
              <nav
                aria-label="Categorias do balneário"
                className="studio-scroll flex gap-1.5 overflow-x-auto rounded-2xl bg-[#041236]/80 p-2 shadow-xl backdrop-blur-md lg:flex-col lg:overflow-x-visible"
              >
                <button
                  type="button"
                  onClick={() => setView("overview")}
                  className="flex shrink-0 items-center gap-2.5 rounded-xl bg-[#C8DEFF] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#041338] shadow"
                >
                  <SlidersIcon className="h-4 w-4 text-[#0057B8]" />
                  <span>Lutador</span>
                  {profile.isDirty && <span className="ml-auto h-2 w-2 rounded-full bg-accent-yellow" />}
                </button>

                {LOCKER_PARTS.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => openPicker(cat.id)}
                    className="flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-extrabold uppercase tracking-wider text-candongueiro-white/85 transition hover:bg-white/10 hover:text-candongueiro-white"
                  >
                    <span className="text-white/75">{cat.icon}</span>
                    <span>{cat.label}</span>
                  </button>
                ))}

                <div className="my-1 hidden h-px bg-white/10 lg:block" />

                <button
                  type="button"
                  onClick={() => loadoutsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })}
                  className="flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-extrabold uppercase tracking-wider text-candongueiro-white/85 transition hover:bg-white/10 hover:text-candongueiro-white"
                >
                  <BookmarkIcon className="h-4 w-4 text-accent-yellow" />
                  <span>Conjuntos</span>
                </button>

                <Link
                  href="/perfil"
                  className="flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-extrabold uppercase tracking-wider text-candongueiro-white/85 transition hover:bg-white/10 hover:text-candongueiro-white"
                >
                  <PaletteIcon className="h-4 w-4 text-[#7CC4FF]" />
                  <span>Equipa &amp; Perfil</span>
                </Link>
              </nav>
            </aside>

            {/* Centro-Esquerda Aberto (direto no fundo azul, sem caixa exterior!) */}
            <section className="pointer-events-auto order-3 mt-44 space-y-4 sm:mt-48 lg:order-2 lg:mt-0">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#7CC4FF]">
                  O Meu Balneário
                </p>
                <h1 className="font-display text-4xl italic leading-none tracking-wide text-candongueiro-white drop-shadow sm:text-5xl">
                  PERSONAGEM
                </h1>
                <p className="mt-1 text-sm font-extrabold uppercase tracking-[0.18em] text-[#8AC4FF]">
                  Traje &amp; Equipamento
                </p>
              </div>

              {/* Grelha 3x2 de quadrados azuis luminosos */}
              <div className="grid max-w-md grid-cols-3 gap-3">
                {LOCKER_PARTS.map((cat) => {
                  const option = getPartOption(cat.id, profile.avatarCfg[cat.id]);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => openPicker(cat.id)}
                      className="game-tile group relative flex aspect-square flex-col items-center justify-between rounded-2xl p-2.5 text-left transition hover:scale-[1.03] hover:ring-2 hover:ring-white/85 focus:outline-none focus:ring-2 focus:ring-white"
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/80">
                          {cat.label}
                        </span>
                        <span className="flex h-4 w-6 items-center justify-center rounded-full bg-white/85 text-[#041338] opacity-85 transition group-hover:opacity-100">
                          <DotsIcon className="h-3.5 w-3.5" />
                        </span>
                      </div>

                      <div className="flex flex-1 items-center justify-center">
                        <ItemArtwork part={cat.id} option={option} className="h-14 w-14 drop-shadow-[0_4px_10px_rgba(2,11,36,0.45)]" />
                      </div>

                      <span className="w-full truncate text-center text-xs font-extrabold text-white drop-shadow-xs">
                        {option?.label ?? profile.avatarCfg[cat.id]}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Botões empilhados estilo Fortnite (SAVE CHARACTER / LOADOUT OPTIONS) */}
              <div className="flex max-w-xs flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleSaveFighter}
                  disabled={profile.saving || lockedCount > 0}
                  className={`w-full rounded-xl px-5 py-2.5 text-left font-display text-sm italic tracking-wider shadow-lg transition disabled:opacity-50 ${
                    profile.isDirty
                      ? "bg-[#FFD100] text-[#05163B] hover:bg-[#ffe033]"
                      : "bg-[#DCEBFF] text-[#05163B] hover:bg-white"
                  }`}
                >
                  {profile.saving
                    ? "A GUARDAR..."
                    : profile.isDirty
                      ? "GUARDAR PERSONAGEM •"
                      : "GUARDAR PERSONAGEM"}
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPresetOpen((v) => !v)}
                    className="flex-1 rounded-xl bg-[#DCEBFF] px-4 py-2 text-left text-xs font-extrabold uppercase tracking-wider text-[#05163B] shadow transition hover:bg-white"
                  >
                    Opções de Conjunto
                  </button>
                  <button
                    type="button"
                    onClick={randomizeCurrentOrAll}
                    title="Misturar ao calhas (Tecla R)"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#041236]/80 px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-candongueiro-white backdrop-blur-md transition hover:bg-[#082261]"
                  >
                    <ShuffleIcon className="h-3.5 w-3.5 text-accent-yellow" />
                    Ao Calhas
                  </button>
                </div>
              </div>

              {presetOpen && (
                <form
                  onSubmit={handleSavePreset}
                  className="flex max-w-md gap-2 rounded-xl bg-[#041236]/85 p-2.5 backdrop-blur-md"
                >
                  <input
                    type="text"
                    maxLength={20}
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Nome do conjunto (ex: Zungueira Pro)"
                    className="min-w-0 flex-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-accent-yellow"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-accent-yellow px-3 py-1.5 text-xs font-extrabold uppercase tracking-wider text-[#05163B] hover:bg-[#ffe033]"
                  >
                    Guardar
                  </button>
                </form>
              )}

              {toast && (
                <p
                  aria-live="polite"
                  className={`max-w-md rounded-xl px-3.5 py-2 text-xs font-bold backdrop-blur-md ${
                    toast.ok ? "bg-emerald-500/20 text-emerald-200" : "bg-accent-red/25 text-rose-200"
                  }`}
                >
                  {toast.text}
                </p>
              )}

              {/* Strip inferior CONJUNTOS GUARDADOS (matching Image 1 SAVED CHARACTER) */}
              <div ref={loadoutsSectionRef} className="pt-2">
                <div className="mb-2 flex items-center gap-2">
                  <h2 className="font-display text-lg italic tracking-wider text-white/75">
                    CONJUNTOS GUARDADOS
                  </h2>
                  <span className="text-xs font-extrabold text-white/50">{savedLoadouts.length}/6</span>
                </div>
                {savedLoadouts.length === 0 ? (
                  <p className="max-w-md text-xs font-semibold text-white/65">
                    Clica em &ldquo;Opções de Conjunto&rdquo; para guardar atalhos rápidos de roupa.
                  </p>
                ) : (
                  <div className="studio-scroll flex max-w-md gap-2.5 overflow-x-auto pb-1">
                    {savedLoadouts.map((preset) => {
                      const shirtOpt = getPartOption("shirt", preset.avatar.shirt);
                      const pantsOpt = getPartOption("pants", preset.avatar.pants);
                      return (
                        <div
                          key={preset.id}
                          className="game-tile group relative flex w-28 shrink-0 flex-col rounded-xl p-2 transition hover:ring-2 hover:ring-white/80"
                        >
                          <button
                            type="button"
                            onClick={() => handleApplyPreset(preset)}
                            className="flex flex-col items-center text-center"
                          >
                            <div className="flex items-center gap-1">
                              <ItemArtwork part="shirt" option={shirtOpt} className="h-9 w-9" />
                              <ItemArtwork part="pants" option={pantsOpt} className="h-9 w-9" />
                            </div>
                            <span className="mt-1 w-full truncate text-[11px] font-extrabold text-white">
                              {preset.name}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Remover ${preset.name}`}
                            onClick={() => handleDeletePreset(preset.id)}
                            className="absolute right-1 top-1 rounded bg-[#041236]/75 p-1 text-white/70 opacity-0 transition hover:text-accent-red group-hover:opacity-100"
                          >
                            <TrashIcon className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Direita: Legenda flutuante junto aos pés do lutador 3D (matching Image 1) */}
            <aside className="pointer-events-auto order-1 hidden self-end pb-6 text-right lg:order-3 lg:block">
              <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#8AC4FF]">
                TRAJE · ESTILO MAKA ONLINE
              </p>
              <p className="mt-0.5 font-display text-4xl italic leading-none tracking-wide text-candongueiro-white drop-shadow-[0_4px_12px_rgba(2,11,36,0.75)]">
                {profile.nickname || "LUTADOR"}
              </p>
              <p className="mt-2 text-xs font-bold text-white/75">Este lutador é utilizável em:</p>
              <div className="mt-1.5 flex flex-wrap justify-end gap-1.5">
                {["Equipas", "Todos contra todos", "Esquadrões"].map((modeName) => (
                  <span
                    key={modeName}
                    className="rounded bg-[#020B24]/75 px-2.5 py-0.5 text-[11px] font-extrabold italic text-white backdrop-blur-xs"
                  >
                    {modeName}
                  </span>
                ))}
              </div>
            </aside>
          </div>
        ) : (
          /* ======================== SELETOR DE PEÇAS (IMAGEM 3) ======================== */
          <div className="grid items-start gap-6 lg:grid-cols-[0.95fr_1.05fr]">
            {/* Espaço esquerdo reservado para o lutador 3D desimpedido */}
            <div className="pointer-events-none flex min-h-[230px] items-end lg:min-h-[460px]">
              <div className="pointer-events-auto hidden rounded-xl bg-[#020B24]/60 px-3.5 py-2 backdrop-blur-md lg:block">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#7CC4FF]">
                  A Pré-visualizar
                </p>
                <p className="font-display text-xl italic text-candongueiro-white">
                  {getPartOption(activePart, profile.avatarCfg[activePart])?.label ?? profile.avatarCfg[activePart]}
                </p>
              </div>
            </div>

            {/* Direita aberta (sem caixa exterior!) matching Image 3 */}
            <section className="pointer-events-auto space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="font-display text-4xl italic leading-none tracking-wide text-candongueiro-white drop-shadow">
                  PERSONAGEM
                </h1>
                <button
                  type="button"
                  onClick={() => setView("overview")}
                  className="rounded-full bg-[#DCEBFF] px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-[#05163B] shadow transition hover:bg-white"
                >
                  ← Voltar
                </button>
              </div>

              {/* Sub-separadores horizontais das peças */}
              <div className="studio-scroll flex gap-1.5 overflow-x-auto pb-1">
                {LOCKER_PARTS.map((cat) => {
                  const active = activePart === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setActivePart(cat.id);
                        setSearch("");
                      }}
                      className={`shrink-0 rounded-full px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider transition ${
                        active
                          ? "bg-[#DCEBFF] text-[#05163B] shadow"
                          : "bg-[#041236]/60 text-white/85 hover:bg-white/15 hover:text-white"
                      }`}
                    >
                      {cat.short}
                    </button>
                  );
                })}
              </div>

              {/* Barra de busca + ordenar + filtrar (como na Imagem 3) */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-[#041236]/65 px-3.5 py-2 backdrop-blur-md">
                  <SearchIcon className="h-4 w-4 shrink-0 text-white/70" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar..."
                    aria-label="Buscar item"
                    className="min-w-0 flex-1 bg-transparent text-sm font-bold text-white placeholder:text-white/55 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setSortByLevel((v) => !v)}
                  aria-pressed={sortByLevel}
                  title="Ordenar por nível"
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-extrabold uppercase tracking-wider backdrop-blur-md transition ${
                    sortByLevel ? "bg-[#DCEBFF] text-[#05163B]" : "bg-[#041236]/65 text-white/85 hover:bg-white/15"
                  }`}
                >
                  <SortIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{sortByLevel ? "Por Nível" : "Padrão"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOnlyUnlocked((v) => !v)}
                  aria-pressed={onlyUnlocked}
                  title="Mostrar apenas desbloqueados"
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-extrabold uppercase tracking-wider backdrop-blur-md transition ${
                    onlyUnlocked ? "bg-accent-yellow text-[#05163B]" : "bg-[#041236]/65 text-white/85 hover:bg-white/15"
                  }`}
                >
                  <FilterIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{onlyUnlocked ? "Desbloqueados" : "Todos"}</span>
                </button>
              </div>

              <div className="flex items-center justify-between text-xs font-extrabold text-white/80">
                <span>Tudo ({filteredOptions.length})</span>
                {profile.isDirty && (
                  <button
                    type="button"
                    onClick={handleSaveFighter}
                    disabled={profile.saving || lockedCount > 0}
                    className="rounded-lg bg-[#FFD100] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#05163B] shadow hover:bg-[#ffe033] disabled:opacity-50"
                  >
                    {profile.saving ? "A guardar..." : "Guardar Alterações"}
                  </button>
                )}
              </div>

              {/* Grelha 4 colunas com Padrão + Aleatório + Itens */}
              <div className="studio-scroll grid max-h-[370px] grid-cols-3 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-4">
                {/* Padrão (cabide, como na Imagem 3) */}
                <button
                  type="button"
                  onClick={() => choosePartValue(activePart, DEFAULT_AVATAR[activePart])}
                  className="game-tile flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl p-2 text-center transition hover:scale-[1.03] hover:ring-2 hover:ring-white/85"
                >
                  <HangerIcon className="h-10 w-10 text-white" />
                  <span className="text-[11px] font-extrabold text-white">Padrão</span>
                </button>

                {/* Aleatório (como na Imagem 3) */}
                <button
                  type="button"
                  onClick={randomizeCurrentOrAll}
                  className="game-tile flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl p-2 text-center transition hover:scale-[1.03] hover:ring-2 hover:ring-white/85"
                >
                  <ShuffleIcon className="h-9 w-9 text-white" />
                  <span className="text-[11px] font-extrabold text-white">Aleatório</span>
                </button>

                {filteredOptions.map((option) => {
                  const selected = profile.avatarCfg[activePart] === option.id;
                  const isLocked = option.level > profile.level;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={isLocked}
                      aria-pressed={selected}
                      onClick={() => choosePartValue(activePart, option.id)}
                      className={`game-tile relative flex aspect-square flex-col items-center justify-between rounded-2xl p-2 text-center transition ${
                        selected
                          ? "scale-[1.02] ring-3 ring-white shadow-[0_0_20px_rgba(255,255,255,0.4)]"
                          : "hover:scale-[1.03] hover:ring-2 hover:ring-white/75"
                      } ${isLocked ? "cursor-not-allowed opacity-70" : ""}`}
                    >
                      {selected && (
                        <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[#041338] shadow">
                          <CheckIcon className="h-3.5 w-3.5" />
                        </span>
                      )}

                      {isLocked && (
                        <span className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 rounded-2xl bg-[#020B24]/70 backdrop-blur-[1px]">
                          <LockIcon className="h-5 w-5 text-accent-yellow" />
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-white">
                            NV {option.level}
                          </span>
                        </span>
                      )}

                      <div className="flex flex-1 items-center justify-center">
                        <ItemArtwork part={activePart} option={option} className="h-14 w-14" />
                      </div>
                      <span className="w-full truncate text-[11px] font-extrabold leading-tight text-white">
                        {option.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {toast && (
                <p
                  aria-live="polite"
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold backdrop-blur-md ${
                    toast.ok ? "bg-emerald-500/20 text-emerald-200" : "bg-accent-red/25 text-rose-200"
                  }`}
                >
                  {toast.text}
                </p>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Barra Inferior Flutuante (matching Image 2 & 3) */}
      <StudioBottomBar
        left={
          <>
            {view === "picker" ? (
              <button
                type="button"
                onClick={() => setView("overview")}
                className="flex items-center gap-1.5 text-white hover:text-accent-yellow"
              >
                <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px]">ESC</span>
                <span>Voltar</span>
              </button>
            ) : (
              <span className="text-white/75">Arrastar: Rodar 3D</span>
            )}
            <span className="text-white/30">|</span>
            <button
              type="button"
              onClick={randomizeCurrentOrAll}
              className="flex items-center gap-1 text-white/90 hover:text-accent-yellow"
            >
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
          <>
            <div className="hidden items-center gap-1 md:flex">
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
            <span className="hidden text-white/30 md:inline">|</span>
            <button
              type="button"
              onClick={handleSaveFighter}
              disabled={profile.saving || lockedCount > 0}
              className="font-extrabold uppercase tracking-wider text-accent-yellow hover:underline disabled:opacity-50"
            >
              {profile.saving ? "A guardar..." : "Guardar Personagem"}
            </button>
          </>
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
