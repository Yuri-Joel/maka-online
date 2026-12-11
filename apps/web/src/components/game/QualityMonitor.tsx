"use client";

/**
 * Qualidade gráfica. "baixa": dpr 1 e metade dos figurantes. Liga-se sozinha se o FPS ficar abaixo de 40
 * durante 3 s seguidos (telemóveis fracos); o jogador pode mudar à mão (fica guardado no browser).
 */
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";

export type Quality = "high" | "low";
const KEY = "maka_quality";
const LOW_FPS = 40;
const LOW_FOR_S = 3;
/** os primeiros segundos não contam (a carregar modelos e a compilar shaders) */
const WARMUP_S = 5;

export function storedQuality(): Quality | null {
  if (typeof window === "undefined") return null;
  const v = window.localStorage.getItem(KEY);
  return v === "high" || v === "low" ? v : null;
}

export function storeQuality(q: Quality) {
  window.localStorage.setItem(KEY, q);
}

/** Dentro do Canvas: chama onLow uma vez se o FPS ficar baixo. */
export function QualityMonitor({ onLow }: { onLow: () => void }) {
  const t = useRef(0);
  const slow = useRef(0);
  const frames = useRef(0);
  const acc = useRef(0);
  const fired = useRef(false);
  useFrame((_, delta) => {
    if (fired.current) return;
    t.current += delta;
    if (t.current < WARMUP_S) return;
    frames.current++;
    acc.current += delta;
    if (acc.current < 0.5) return;
    const fps = frames.current / acc.current;
    slow.current = fps < LOW_FPS ? slow.current + acc.current : 0;
    frames.current = 0;
    acc.current = 0;
    if (slow.current >= LOW_FOR_S) {
      fired.current = true;
      onLow();
    }
  });
  return null;
}
