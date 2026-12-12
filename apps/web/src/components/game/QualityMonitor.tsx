"use client";

/**
 * Qualidade gráfica.
 * - Resolução dinâmica (sempre): o custo do jogo está em pintar píxeis (GPU integrada), por isso, se o FPS ficar
 *   abaixo de 52, baixa a resolução aos poucos até 0,75 (0,6 nos telemóveis); com folga (> 58) volta a subir.
 * - "baixa": resolução máxima 1 e metade dos figurantes. Liga-se sozinha se, já na resolução mínima, o FPS
 *   continuar abaixo de 40 durante 3 s; o jogador pode mudar à mão (fica guardado no browser).
 */
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";

export type Quality = "high" | "low";
const KEY = "maka_quality";
const DPR_MIN = 0.75;
/** telemóveis: ecrãs com 2–3× de densidade e GPU fraca; a resolução pode descer mais */
const DPR_MIN_TOUCH = 0.6;
const DPR_STEP = 0.25;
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

/** Telemóvel ou tablet (o dedo é o rato). */
export function isTouchDevice(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
}

/**
 * Resolução máxima para cada qualidade (a do ecrã, limitada). Num telemóvel, 1,25 já fica nítido num ecrã pequeno
 * e são ~30% menos píxeis para pintar do que 1,5 (o que mais pesa na GPU de um telemóvel).
 */
export function maxDpr(q: Quality): number {
  const screen = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const touch = isTouchDevice();
  return Math.min(screen, q === "high" ? (touch ? 1.25 : 1.5) : touch ? 0.9 : 1);
}

function minDpr(): number {
  return isTouchDevice() ? DPR_MIN_TOUCH : DPR_MIN;
}

/**
 * Dentro do Canvas. A resolução é a prop dpr do Canvas (o r3f volta a aplicá-la a cada render), por isso
 * o monitor só a propõe com onDpr. onLow: chamado uma vez se nem na resolução mínima chega aos 40 FPS.
 */
export function QualityMonitor({
  quality,
  onDpr,
  onLow,
}: {
  quality: Quality;
  onDpr: (dpr: number) => void;
  onLow?: () => void;
}) {
  const setDpr = onDpr;
  const st = useRef({ t: 0, frames: 0, acc: 0, slow: 0, good: 0, low: 0, dpr: 0, fired: false, drops: 0 });
  useFrame((_, delta) => {
    const s = st.current;
    const top = maxDpr(quality);
    if (s.dpr === 0 || s.dpr > top) {
      s.dpr = top;
      setDpr(top);
    }
    s.t += delta;
    if (s.t < WARMUP_S) return;
    s.frames++;
    s.acc += delta;
    if (s.acc < 1) return;
    const fps = s.frames / s.acc;
    const span = s.acc;
    s.frames = 0;
    s.acc = 0;

    s.slow = fps < 52 ? s.slow + span : 0;
    s.good = fps > 58 ? s.good + span : 0;
    // cada descida dobra a espera antes de voltar a tentar subir (5 s, 10 s, 20 s… até 2 min): sem oscilar
    const floor = minDpr();
    if (s.slow >= 2 && s.dpr > floor) {
      s.dpr = Math.max(floor, s.dpr - DPR_STEP);
      setDpr(s.dpr);
      s.slow = 0;
      s.good = 0;
      s.drops++;
    } else if (s.good >= Math.min(120, 5 * 2 ** s.drops) && s.dpr < top) {
      s.dpr = Math.min(top, s.dpr + DPR_STEP);
      setDpr(s.dpr);
      s.good = 0;
    }

    if (!onLow || s.fired) return;
    s.low = fps < LOW_FPS && s.dpr <= minDpr() ? s.low + span : 0;
    if (s.low >= LOW_FOR_S) {
      s.fired = true;
      onLow();
    }
  });
  return null;
}
