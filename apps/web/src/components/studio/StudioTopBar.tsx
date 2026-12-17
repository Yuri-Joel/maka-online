"use client";

import * as Dialog from "@radix-ui/react-dialog";
import type { Team } from "@maka/shared";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import {
  CloseIcon,
  ControlsIcon,
  FistIcon,
  GridIcon,
  StarIcon,
  UserIcon,
} from "@/components/icons/MakaIcons";
import { TEAM_META } from "@/lib/playerSession";
import { MusicToggle } from "@/components/ui/MusicToggle";

export type StudioNavId = "jogar" | "avatares" | "balneario" | "salas" | "grupos" | "amigos" | "rankings" | "perfil" | "ajuda";

const NAV_ITEMS: readonly { id: StudioNavId; label: string; href: string }[] = [
  { id: "jogar", label: "JOGAR", href: "/" },
  { id: "avatares", label: "AVATARES", href: "/avatares" },
  { id: "balneario", label: "BALNEÁRIO", href: "/balneario" },
  { id: "salas", label: "SALAS", href: "/salas" },
  { id: "grupos", label: "GRUPOS", href: "/grupos" },
  { id: "amigos", label: "AMIGOS", href: "/amigos" },
  { id: "rankings", label: "RANKINGS", href: "/rankings" },
  { id: "perfil", label: "PERFIL", href: "/perfil" },
  { id: "ajuda", label: "AJUDA", href: "/ajuda" },
];

interface StudioTopBarProps {
  active: StudioNavId;
  level?: number;
  xp?: number;
  nickname?: string;
  team?: Team;
  portrait?: string | null;
  lockerDirty?: boolean;
  onOpenNickname?: () => void;
}

export function StudioTopBar({
  active,
  level = 1,
  xp = 0,
  nickname = "",
  team = "blue",
  portrait = null,
  lockerDirty = false,
  onOpenNickname,
}: StudioTopBarProps) {
  const [controlsOpen, setControlsOpen] = useState(false);

  return (
    <>
      <header className="relative z-20 mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 pt-3.5 sm:px-8 sm:pt-4">
        {/* Esquerda: ícone de menu + abas flutuantes diretas sobre o estúdio */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Link
            href="/"
            aria-label="Início Maka Online"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-candongueiro-white/90 transition hover:bg-white/10 hover:text-candongueiro-white"
          >
            <GridIcon className="h-5 w-5" />
          </Link>

          <nav aria-label="Menu principal" className="studio-scroll flex items-center gap-1 overflow-x-auto sm:gap-1.5">
            {NAV_ITEMS.map((item) => {
              const isActive = active === item.id;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative shrink-0 rounded-lg px-3 py-1 text-xs font-extrabold uppercase tracking-wider transition sm:px-3.5 sm:py-1.5 sm:text-sm ${
                    isActive
                      ? "bg-[#DCEBFF] text-[#05163B] shadow-[0_2px_12px_rgba(220,235,255,0.3)]"
                      : "text-candongueiro-white/90 hover:bg-white/10 hover:text-candongueiro-white"
                  }`}
                >
                  {item.label}
                  {item.id === "balneario" && lockerDirty && (
                    <span
                      className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-[#05163B] bg-accent-yellow"
                      title="Alterações por guardar"
                    />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Direita: contador NV/XP + botão circular de perfil + controlos */}
        <div className="flex items-center gap-2.5">
          <div className="hidden items-center gap-1.5 text-sm font-extrabold tracking-wide text-candongueiro-white sm:flex">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent-yellow text-[#05163B]">
              <StarIcon className="h-3.5 w-3.5" />
            </span>
            <span>NV {level}</span>
            <span className="text-white/40">·</span>
            <span className="text-white/85">{xp.toLocaleString("pt-PT")} XP</span>
          </div>

          <MusicToggle />

          <button
            type="button"
            onClick={() => setControlsOpen(true)}
            aria-label="Controlos do jogo"
            title="Controlos do jogo"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-candongueiro-white/90 transition hover:bg-white/20"
          >
            <ControlsIcon className="h-4 w-4" />
          </button>

          {onOpenNickname ? (
            <button
              type="button"
              onClick={onOpenNickname}
              title={nickname ? `${nickname} (Alterar)` : "Definir Nome"}
              aria-label={nickname ? `Perfil de ${nickname}` : "Definir Nome"}
              className="relative flex h-9 w-9 items-center justify-center rounded-full border-2 border-white/80 bg-[#05163B] text-candongueiro-white shadow-md transition hover:scale-105 hover:border-accent-yellow"
            >
              {portrait ? (
                <span className="relative h-full w-full overflow-hidden rounded-full">
                  <Image src={portrait} alt={nickname || "Avatar"} fill unoptimized sizes="36px" className="object-cover object-top" />
                </span>
              ) : (
                <UserIcon className="h-4 w-4" />
              )}
              <span
                className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#05163B]"
                style={{ backgroundColor: TEAM_META[team].primaryColor }}
              />
            </button>
          ) : (
            <Link
              href="/perfil"
              title={nickname || "Perfil"}
              aria-label="Ver perfil"
              className="relative flex h-9 w-9 items-center justify-center rounded-full border-2 border-white/80 bg-[#05163B] text-candongueiro-white shadow-md transition hover:scale-105 hover:border-accent-yellow"
            >
              {portrait ? (
                <span className="relative h-full w-full overflow-hidden rounded-full">
                  <Image src={portrait} alt={nickname || "Avatar"} fill unoptimized sizes="36px" className="object-cover object-top" />
                </span>
              ) : (
                <UserIcon className="h-4 w-4" />
              )}
              <span
                className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#05163B]"
                style={{ backgroundColor: TEAM_META[team].primaryColor }}
              />
            </Link>
          )}
        </div>
      </header>

      <Dialog.Root open={controlsOpen} onOpenChange={setControlsOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 border-white/25 bg-[#041436]/95 p-6 shadow-2xl backdrop-blur-xl focus:outline-none">
            <div className="flex items-start justify-between gap-4">
              <div>
                <Dialog.Title className="font-display text-2xl italic tracking-wide text-accent-yellow">
                  CONTROLOS DO JOGO
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm font-semibold text-text-muted">
                  Comandos rápidos para PC e telemóvel na fila da água.
                </Dialog.Description>
              </div>
              <Dialog.Close
                aria-label="Fechar"
                className="rounded-lg border border-white/20 p-1.5 text-candongueiro-white hover:bg-white/10"
              >
                <CloseIcon className="h-5 w-5" />
              </Dialog.Close>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-white/5 p-4 text-sm">
                <p className="font-extrabold uppercase tracking-wider text-accent-yellow">PC (Teclado)</p>
                <ul className="mt-2 space-y-1.5 font-semibold text-text-muted">
                  <li>Mover: <span className="text-candongueiro-white">W A S D</span></li>
                  <li>Soco / Disparar: <span className="text-candongueiro-white">J</span></li>
                  <li>Agarrar: <span className="text-candongueiro-white">K</span></li>
                  <li>Guarda / Escudo: <span className="text-candongueiro-white">Espaço</span></li>
                  <li>Carregar e Atirar: <span className="text-candongueiro-white">Q</span></li>
                  <li>Água / Curar: <span className="text-candongueiro-white">E</span></li>
                  <li>Trocar / Largar: <span className="text-candongueiro-white">R / G</span></li>
                  <li>Ordens (Esquadrões): <span className="text-candongueiro-white">1 2 3</span></li>
                </ul>
              </div>
              <div className="rounded-xl bg-white/5 p-4 text-sm">
                <p className="flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-accent-red">
                  <FistIcon className="h-4 w-4" />
                  Telemóvel
                </p>
                <ul className="mt-2 space-y-1.5 font-semibold text-text-muted">
                  <li>Esquerda: <span className="text-candongueiro-white">Joystick virtual</span></li>
                  <li>Direita: <span className="text-candongueiro-white">Soco, Agarrar, Guarda e Atirar</span></li>
                  <li>Troca rápida: <span className="text-candongueiro-white">Botão TROCA e ÁGUA</span></li>
                  <li>Orientação: <span className="text-candongueiro-white">Modo paisagem</span></li>
                </ul>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
