"use client";

/**
 * Botão da música (liga/desliga) para o menu. O mesmo estado do botão "Música" do HUD do jogo:
 * mudar num lado muda no outro (fica guardado no browser).
 */
import { useSyncExternalStore } from "react";
import { MusicIcon } from "@/components/icons/MakaIcons";
import { audio } from "@/lib/fx";
import { musicEnabled, setMusicEnabled, startMusic, subscribeMusic } from "@/lib/music";

/** A música está ligada? (no servidor: true, para não piscar) */
export function useMusicEnabled(): boolean {
  return useSyncExternalStore(subscribeMusic, musicEnabled, () => true);
}

export function MusicToggle({ className = "" }: { className?: string }) {
  const on = useMusicEnabled();
  const label = on ? "Desligar a música" : "Ligar a música";
  return (
    <button
      type="button"
      onClick={() => {
        setMusicEnabled(!on);
        // se ainda não tinha começado (sem splash), começa já com este clique
        if (!on) startMusic(audio());
      }}
      aria-label={label}
      aria-pressed={on}
      title={label}
      className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
        on ? "bg-white/10 text-candongueiro-white/90 hover:bg-white/20" : "bg-white/5 text-candongueiro-white/40 hover:bg-white/15"
      } ${className}`}
    >
      <MusicIcon className="h-4 w-4" off={!on} />
    </button>
  );
}
