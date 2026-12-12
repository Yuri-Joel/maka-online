"use client";

/** Clarão vermelho e azul nas bordas do ecrã quando a polícia chega (uns 4 s). */
import { useEffect, useState } from "react";

export function PoliceAlert({ startedAt }: { startedAt: number }) {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setPhase((p) => p + 1), 220);
    const stop = setTimeout(() => clearInterval(t), 4300);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [startedAt]);
  if (phase * 220 > 4000) return null;
  const color = phase % 2 === 0 ? "rgba(239,68,68,0.75)" : "rgba(59,130,246,0.75)";
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-30"
      style={{ boxShadow: `inset 0 0 90px 28px ${color}`, transition: "box-shadow 120ms linear" }}
    />
  );
}
