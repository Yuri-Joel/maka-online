"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";

const GameClient = dynamic(() => import("@/components/game/GameClient"), {
  ssr: false,
  loading: () => (
    <div className="flex h-screen w-screen flex-col items-center justify-center bg-candongueiro-navy text-candongueiro-white">
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-accent-yellow border-t-transparent" />
      <p className="mt-4 font-display text-xl tracking-wider text-accent-yellow">
        A CARREGAR A FILA DA ÁGUA...
      </p>
    </div>
  ),
});

export default function JogoLoader() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen w-screen items-center justify-center bg-candongueiro-navy font-display text-xl text-accent-yellow">
          A PREPARAR SALA...
        </div>
      }
    >
      <GameClient />
    </Suspense>
  );
}
