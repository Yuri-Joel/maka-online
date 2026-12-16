"use client";

/**
 * "Instalar app" (PWA):
 *  - Android/Chrome/Edge: o browser avisa (beforeinstallprompt) quando a app pode ser instalada; o botão abre o pedido.
 *    Só acontece em HTTPS (ou localhost) e com o service worker activo (produção): pelo IP da rede em http não aparece.
 *  - iPhone/iPad: não há pedido automático; o botão mostra como fazer (Partilhar → Adicionar ao ecrã principal).
 *  - Já instalada (a correr em ecrã inteiro/standalone): não mostra nada.
 */
import { useEffect, useState } from "react";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: fullscreen)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function InstallAppButton({ className = "" }: { className?: string }) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [help, setHelp] = useState(false);
  const [installed, setInstalled] = useState(true);

  useEffect(() => {
    if (isStandalone()) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPromptEvent);
      setInstalled(false);
    };
    const onInstalled = () => {
      setPrompt(null);
      setInstalled(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    // no iPhone não há evento: mostra sempre o botão com as instruções
    const t = setTimeout(() => {
      if (isIos()) {
        setIos(true);
        setInstalled(false);
      }
    }, 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || (!prompt && !ios)) return null;

  async function install() {
    if (!prompt) return setHelp((h) => !h);
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") setInstalled(true);
    setPrompt(null);
  }

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onClick={() => void install()}
        className={`rounded-full bg-accent-yellow px-3 py-1 text-xs font-extrabold uppercase text-[#05163B] ${className}`}
      >
        Instalar app
      </button>
      {help && (
        <span className="absolute bottom-full right-0 mb-2 w-64 rounded-xl border-2 border-accent-yellow bg-candongueiro-navy p-3 text-left text-xs font-semibold normal-case text-candongueiro-white shadow-2xl">
          No Safari, toca em <strong>Partilhar</strong> (o quadrado com a seta) e depois em{" "}
          <strong>Adicionar ao ecrã principal</strong>. O jogo abre em ecrã inteiro, como uma app.
        </span>
      )}
    </span>
  );
}
