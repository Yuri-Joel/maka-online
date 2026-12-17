"use client";

/**
 * Splash ao abrir o site. O browser só deixa tocar som depois de um toque ou de um clique, por isso a entrada é
 * um toque: nesse momento a música começa (lib/music.ts) e o splash desaparece. Aparece em cada carregamento
 * da página (a música recomeça do zero); a navegar dentro do site já não volta (a música continua a tocar).
 */
import Image from "next/image";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { audio } from "@/lib/fx";
import { musicEnabled, musicStarted, startMusic } from "@/lib/music";

const FADE_MS = 350;
const noSubscribe = () => () => {};

export function SplashScreen() {
  const [state, setState] = useState<"shown" | "leaving" | "gone">("shown");
  // só se sabem no browser (localStorage, música já a tocar); no servidor: null / false
  const musicOn = useSyncExternalStore(noSubscribe, musicEnabled, () => null);
  const alreadyPlaying = useSyncExternalStore(noSubscribe, musicStarted, () => false);

  const enter = useCallback(() => {
    if (state !== "shown") return;
    // dentro do toque: retoma o áudio e começa a música já
    startMusic(audio());
    setState("leaving");
    window.setTimeout(() => setState("gone"), FADE_MS);
  }, [state]);

  useEffect(() => {
    if (state !== "shown") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") enter();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, enter]);

  // já com música a tocar (o layout voltou a montar a navegar no site): não aparece outra vez
  if (state === "gone" || (state === "shown" && alreadyPlaying)) return null;
  return (
    <button
      type="button"
      onClick={enter}
      aria-label="Entrar no Maka Online"
      className={`fixed inset-0 z-100 flex cursor-pointer flex-col items-center justify-center gap-6 bg-candongueiro-navy px-6 text-center transition-opacity duration-300 ${
        state === "leaving" ? "opacity-0" : "opacity-100"
      }`}
      style={{ background: "radial-gradient(circle at 50% 40%, #0057b8 0%, #071933 70%)" }}
    >
      <Image
        src="/icons/icon-512.png"
        alt=""
        width={144}
        height={144}
        preload
        className="h-28 w-28 rounded-3xl shadow-2xl sm:h-36 sm:w-36"
      />
      <div>
        <h1 className="font-display text-4xl tracking-wide text-accent-yellow sm:text-5xl">MAKA ONLINE</h1>
        <p className="mt-2 text-base font-semibold text-candongueiro-white/80 sm:text-lg">
          Junta o teu grupo e sobrevive à maka!
        </p>
      </div>
      <span className="mt-4 rounded-full border-2 border-accent-yellow px-8 py-3 font-display text-lg tracking-wider text-accent-yellow">
        TOCA PARA ENTRAR
      </span>
      {/* <span className="text-xs font-semibold uppercase tracking-wide text-candongueiro-white/50">
        {musicOn === null ? "\u00a0" : musicOn ? "com música" : "música desligada"}
      </span> */}
    </button>
  );
}
