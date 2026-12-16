"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Suspense, useLayoutEffect, useRef, useState } from "react";
import { isSelfWrittenSearch } from "@/lib/gameUrl";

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
      <FreshGame />
    </Suspense>
  );
}

/**
 * Com cacheComponents, o Next 16 não desmonta a página ao sair: esconde-a (React <Activity>) e guarda o estado.
 * No jogo isso trazia de volta a partida antiga (o ecrã de fim, a sala que já fechou). Por isso o jogo começa do zero:
 * - sempre que a página volta a aparecer (a limpeza do useLayoutEffect corre quando o Activity a esconde);
 * - sempre que se NAVEGA para outro endereço (outra sala, outro mapa, outro modo: "Novo jogo").
 * O endereço que o próprio jogo escreve (a sala onde entrou, replaceGameUrl) não conta: recomeçar por isso fazia
 * sair da sala e voltar a entrar em ciclo (sozinho, cada volta criava uma sala nova e carregava tudo outra vez).
 */
function FreshGame() {
  const params = useSearchParams().toString();
  const [visit, setVisit] = useState(0);
  // os parâmetros da última navegação a sério (ajustado durante o render, o padrão do React para "estado derivado")
  const [navParams, setNavParams] = useState(params);
  if (params !== navParams && !isSelfWrittenSearch(params)) setNavParams(params);
  // em desenvolvimento, o StrictMode corre limpeza + efeito logo a seguir, sem esconder nada: isso não conta como
  // nova visita (contava, e o jogo ligava-se duas vezes: 4001 e o mapa carregado a dobrar)
  const pending = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (pending.current !== null) {
      window.clearTimeout(pending.current);
      pending.current = null;
    }
    return () => {
      pending.current = window.setTimeout(() => {
        pending.current = null;
        setVisit((v) => v + 1);
      }, 0);
    };
  }, []);
  return <GameClient key={`${visit}|${navParams}`} />;
}
